-- Saltroad schema.
-- Rule of thumb: the browser only ever holds the publishable key, so anything a visitor must
-- not see has to be refused by a policy in this file, never merely hidden by the UI.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;

-- Not exposed through the API. Holds helpers and the search index.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;

---------------------------------------------------------------- profiles

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '' check (char_length(display_name) <= 80),
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now()
);

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- role is never read from user-supplied metadata.
  insert into public.profiles (id, email, display_name)
  values (new.id, coalesce(new.email, ''), left(coalesce(new.raw_user_meta_data ->> 'display_name', ''), 80));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function private.handle_user_email();

---------------------------------------------------------------- memberships and codes

-- One row per purchase or complimentary grant. user_id stays null until a code is redeemed.
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  source text not null check (source in ('gumroad', 'complimentary')),
  status text not null default 'active' check (status in ('active', 'cancelled', 'ended', 'refunded')),
  access_until timestamptz,
  revoked_by_admin boolean not null default false,
  grant_days int check (grant_days between 1 and 3650),
  gumroad_subscription_id text unique,
  buyer_email text,
  last_sale_id text,
  last_sale_at timestamptz,
  last_checked_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default now(),
  check ((source = 'gumroad') = (gumroad_subscription_id is not null)),
  check ((source = 'complimentary') = (grant_days is not null))
);
create index on public.memberships (user_id);
create index on public.memberships (last_checked_at nulls first) where source = 'gumroad';

-- Only a keyed hash is stored; the code itself is shown or emailed once.
create table public.activation_codes (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships (id) on delete cascade,
  code_hash text not null unique,
  code_hint text not null,
  kind text not null default 'code' check (kind in ('code', 'license_key')),
  status text not null default 'available' check (status in ('available', 'redeemed', 'void')),
  redeemed_by uuid references public.profiles (id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index one_available_code_per_membership
  on public.activation_codes (membership_id) where status = 'available';

create table public.activation_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  ip_hash text not null,
  succeeded boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.activation_attempts (user_id, created_at);
create index on public.activation_attempts (ip_hash, created_at);

create table public.webhook_events (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  resource text not null,
  sale_id text,
  subscription_id text,
  outcome text not null,
  detail text not null default ''
);

---------------------------------------------------------------- who may see what

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin')
$$;

-- Access is a date, not a flag: when renewals stop, this turns false by itself.
create function private.has_membership() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships
    where user_id = (select auth.uid()) and access_until > now()
      and not revoked_by_admin and status in ('active', 'cancelled')
  )
$$;
revoke all on function private.is_admin(), private.has_membership() from public;
grant execute on function private.is_admin(), private.has_membership() to anon, authenticated, service_role;

---------------------------------------------------------------- recipes

-- Everything on a recipe card. Public.
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(title) between 1 and 140),
  description text not null,
  cuisine text not null,
  region text not null default '',
  meal_types text[] not null default '{}',
  dietary_tags text[] not null default '{}',
  collections text[] not null default '{}',
  difficulty text not null default 'easy' check (difficulty in ('easy', 'medium', 'advanced')),
  prep_minutes int not null check (prep_minutes >= 0),
  cook_minutes int not null check (cook_minutes >= 0),
  rest_minutes int not null default 0 check (rest_minutes >= 0),
  total_minutes int generated always as (prep_minutes + cook_minutes + rest_minutes) stored,
  servings int not null check (servings between 1 and 100),
  image_url text not null,
  image_alt text not null default '',
  photo_credit text not null default '',
  photo_credit_url text not null default '',
  photo_license text not null default '',
  is_free boolean not null default false,
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What members pay for. A separate table so row-level security can withhold it.
create table public.recipe_details (
  recipe_id uuid primary key references public.recipes (id) on delete cascade,
  ingredients jsonb not null check (jsonb_typeof(ingredients) = 'array'),
  steps jsonb not null check (jsonb_typeof(steps) = 'array'),
  notes text not null default '',
  nutrition jsonb,
  nutrition_source text,
  -- Figures cannot be stored without saying where they came from.
  constraint nutrition_needs_source check (nutrition is null or char_length(coalesce(nutrition_source, '')) > 3)
);

---------------------------------------------------------------- search

create table private.recipe_search (
  recipe_id uuid primary key references public.recipes (id) on delete cascade,
  doc tsvector not null,
  words text not null
);
create index on private.recipe_search using gin (doc);

create function private.index_recipe(rid uuid) returns void
language sql security definer set search_path = '' as $$
  insert into private.recipe_search (recipe_id, doc, words)
  select r.id,
    setweight(to_tsvector('english', extensions.unaccent(r.title)), 'A') ||
    setweight(to_tsvector('english', extensions.unaccent(concat_ws(' ', r.cuisine, r.region, t.tags, r.difficulty))), 'B') ||
    setweight(to_tsvector('english', extensions.unaccent(coalesce(i.items, ''))), 'C') ||
    setweight(to_tsvector('english', extensions.unaccent(r.description)), 'D'),
    lower(extensions.unaccent(concat_ws(' ', r.title, r.cuisine, r.region, t.tags, i.items)))
  from public.recipes r
  left join public.recipe_details d on d.recipe_id = r.id
  cross join lateral (
    select replace(array_to_string(r.meal_types || r.dietary_tags || r.collections, ' '), '-', ' ') as tags
  ) t
  left join lateral (
    select string_agg(x ->> 'item', ' ') as items from jsonb_array_elements(d.ingredients) x
  ) i on true
  where r.id = rid
  on conflict (recipe_id) do update set doc = excluded.doc, words = excluded.words
$$;
revoke all on function private.index_recipe(uuid) from public;

create function private.on_recipe_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.index_recipe(new.id);
  return new;
end $$;
create function private.on_details_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.index_recipe(new.recipe_id);
  return new;
end $$;
create trigger recipes_index after insert or update on public.recipes
  for each row execute function private.on_recipe_change();
create trigger details_index after insert or update on public.recipe_details
  for each row execute function private.on_details_change();

-- Returns cards only. Ingredients are searchable by everyone but never returned.
-- Every word must match. Cuisines and meals widen (any of); diets and collections narrow (all of).
create function public.search_recipes(
  q text default '', cuisines text[] default '{}', meals text[] default '{}',
  diets text[] default '{}', themes text[] default '{}', max_minutes int default null,
  free_only boolean default false, sort text default 'relevance', lim int default 24, off int default 0
) returns table (
  slug text, title text, description text, cuisine text, meal_types text[], dietary_tags text[],
  collections text[], difficulty text, total_minutes int, servings int, image_url text,
  image_alt text, is_free boolean, total_count bigint
) language sql stable security definer set search_path = '' as $$
  with raw as (
    select w, ord from regexp_split_to_table(lower(extensions.unaccent(left(coalesce(q, ''), 200))), '[^a-z0-9]+')
      with ordinality as t(w, ord) where w <> ''
  ), terms as (
    select w, to_tsquery('english', w) as exact, to_tsquery('english', w || ':*') as prefix
    from raw where numnode(to_tsquery('english', w)) > 0 limit 12
  ), hits as (
    select r.*, coalesce((
      select sum(
        ts_rank('{0.05,0.2,0.4,1}', s.doc, t.exact) * 4 + ts_rank('{0.05,0.2,0.4,1}', s.doc, t.prefix)
      ) from terms t), 0) as score
    from public.recipes r join private.recipe_search s on s.recipe_id = r.id
    where r.is_published
      and (not free_only or r.is_free)
      and (cardinality(cuisines) = 0 or r.cuisine = any (cuisines))
      and (cardinality(meals) = 0 or r.meal_types && meals)
      and r.dietary_tags @> diets and r.collections @> themes
      and (max_minutes is null or r.total_minutes <= max_minutes)
      and not exists (
        select 1 from terms t where not (
          s.doc @@ t.exact or s.doc @@ t.prefix
          -- forgives a typo ("spagetti"), but not on short words where everything looks alike
          or (length(t.w) >= 5 and extensions.word_similarity(t.w, s.words) >= 0.55)
        )
      )
  )
  select h.slug, h.title, h.description, h.cuisine, h.meal_types, h.dietary_tags, h.collections,
    h.difficulty, h.total_minutes, h.servings, h.image_url, h.image_alt, h.is_free, count(*) over ()
  from hits h
  order by case when sort = 'quickest' then h.total_minutes end asc,
    case when sort = 'newest' then h.created_at end desc,
    h.score desc, h.is_free desc, h.title
  limit least(greatest(lim, 1), 60) offset greatest(off, 0)
$$;

---------------------------------------------------------------- admin: save a recipe atomically

-- Runs as the caller, so the admin-only policies below decide whether it succeeds.
create function public.save_recipe(p_id uuid, p_card jsonb, p_details jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare rid uuid := coalesce(p_id, gen_random_uuid()); c public.recipes; d public.recipe_details;
begin
  c := jsonb_populate_record(null::public.recipes, p_card);
  d := jsonb_populate_record(null::public.recipe_details, p_details);
  if p_id is null then
    insert into public.recipes (id, slug, title, description, cuisine, region, meal_types, dietary_tags,
      collections, difficulty, prep_minutes, cook_minutes, rest_minutes, servings, image_url, image_alt,
      photo_credit, photo_credit_url, photo_license, is_free, is_published)
    values (rid, c.slug, c.title, c.description, c.cuisine, c.region, c.meal_types, c.dietary_tags,
      c.collections, c.difficulty, c.prep_minutes, c.cook_minutes, c.rest_minutes, c.servings, c.image_url,
      c.image_alt, c.photo_credit, c.photo_credit_url, c.photo_license, c.is_free, c.is_published);
  else
    update public.recipes set slug = c.slug, title = c.title, description = c.description,
      cuisine = c.cuisine, region = c.region, meal_types = c.meal_types, dietary_tags = c.dietary_tags,
      collections = c.collections, difficulty = c.difficulty, prep_minutes = c.prep_minutes,
      cook_minutes = c.cook_minutes, rest_minutes = c.rest_minutes, servings = c.servings,
      image_url = c.image_url, image_alt = c.image_alt, photo_credit = c.photo_credit,
      photo_credit_url = c.photo_credit_url, photo_license = c.photo_license, is_free = c.is_free,
      is_published = c.is_published, updated_at = now()
    where id = rid;
    if not found then raise exception 'recipe not found or not permitted' using errcode = '42501'; end if;
  end if;
  insert into public.recipe_details (recipe_id, ingredients, steps, notes, nutrition, nutrition_source)
  values (rid, d.ingredients, d.steps, coalesce(d.notes, ''), d.nutrition, d.nutrition_source)
  on conflict (recipe_id) do update set ingredients = excluded.ingredients, steps = excluded.steps,
    notes = excluded.notes, nutrition = excluded.nutrition, nutrition_source = excluded.nutrition_source;
  return rid;
end $$;

---------------------------------------------------------------- activation (server only)

-- Counts the attempt before the code is looked at, so parallel guesses cannot slip past the limit.
create function public.begin_activation_attempt(p_user uuid, p_ip_hash text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare attempt bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('activation:' || p_user::text, 0));
  if (select count(*) from public.activation_attempts
      where user_id = p_user and not succeeded and created_at > now() - interval '15 minutes') >= 5
    or (select count(*) from public.activation_attempts
      where ip_hash = p_ip_hash and not succeeded and created_at > now() - interval '15 minutes') >= 25
  then return null; end if;
  insert into public.activation_attempts (user_id, ip_hash) values (p_user, p_ip_hash) returning id into attempt;
  return attempt;
end $$;

-- Links a membership to an account, exactly once. Shared by both kinds of code.
create function private.claim(p_membership uuid, p_user uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.memberships set user_id = p_user,
    access_until = case when source = 'complimentary' then now() + make_interval(days => grant_days) else access_until end
  where id = p_membership and user_id is null and not revoked_by_admin and status in ('active', 'cancelled')
    and (source = 'complimentary' or access_until > now());
  if not found then raise exception 'membership_unavailable'; end if;
end $$;

-- The conditional update is the single-use guarantee: of two simultaneous redemptions, the
-- second waits on the row lock, sees status = 'redeemed', and matches nothing.
create function public.redeem_code(p_code_hash text, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare mid uuid;
begin
  update public.activation_codes set status = 'redeemed', redeemed_by = p_user, redeemed_at = now()
  where code_hash = p_code_hash and status = 'available' returning membership_id into mid;
  if mid is null then return 'invalid'; end if;
  perform private.claim(mid, p_user);
  return 'ok';
exception when raise_exception then
  return 'inactive'; -- the block rolls back, so the code itself is not burned
end $$;

-- For a Gumroad licence key the server has just verified with Gumroad.
create function public.redeem_license(p_membership uuid, p_key_hash text, p_hint text, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform private.claim(p_membership, p_user);
  update public.activation_codes set status = 'void' where membership_id = p_membership and status = 'available';
  insert into public.activation_codes (membership_id, code_hash, code_hint, kind, status, redeemed_by, redeemed_at)
  values (p_membership, p_key_hash, p_hint, 'license_key', 'redeemed', p_user, now())
  -- Only reachable when the account that first redeemed this key was deleted: claim() above
  -- has already refused any membership that still belongs to someone.
  on conflict (code_hash) do update set redeemed_by = excluded.redeemed_by, redeemed_at = excluded.redeemed_at;
  return 'ok';
exception when raise_exception then
  return case when exists (select 1 from public.memberships where id = p_membership and user_id is not null)
    then 'invalid' else 'inactive' end;
end $$;

revoke all on function public.begin_activation_attempt(uuid, text), public.redeem_code(text, uuid),
  public.redeem_license(uuid, text, text, uuid), private.claim(uuid, uuid) from public, anon, authenticated;
grant execute on function public.begin_activation_attempt(uuid, text), public.redeem_code(text, uuid),
  public.redeem_license(uuid, text, text, uuid) to service_role;
revoke all on function public.save_recipe(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_recipe(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.search_recipes to anon, authenticated;

---------------------------------------------------------------- row-level security

alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.activation_codes enable row level security;
alter table public.activation_attempts enable row level security;
alter table public.webhook_events enable row level security;
alter table public.recipes enable row level security;
alter table public.recipe_details enable row level security;

-- Start from nothing, then grant the minimum.
revoke all on public.profiles, public.memberships, public.activation_codes, public.activation_attempts,
  public.webhook_events, public.recipes, public.recipe_details from anon, authenticated;
grant select on public.recipes, public.recipe_details to anon, authenticated;
grant insert, update, delete on public.recipes, public.recipe_details to authenticated;
grant select on public.profiles, public.memberships, public.activation_codes, public.webhook_events to authenticated;
grant update (display_name) on public.profiles to authenticated; -- role is not updatable by anyone signed in
grant all on public.profiles, public.memberships, public.activation_codes, public.activation_attempts,
  public.webhook_events, public.recipes, public.recipe_details to service_role;

create policy "read own profile, admins read all" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "rename self" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "read own membership, admins read all" on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));
create policy "admins read codes" on public.activation_codes for select to authenticated
  using ((select private.is_admin()));
create policy "admins read webhook log" on public.webhook_events for select to authenticated
  using ((select private.is_admin()));

create policy "published recipe cards are public" on public.recipes for select to anon, authenticated
  using (is_published or (select private.is_admin()));
create policy "admins add recipes" on public.recipes for insert to authenticated with check ((select private.is_admin()));
create policy "admins edit recipes" on public.recipes for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins delete recipes" on public.recipes for delete to authenticated using ((select private.is_admin()));

create policy "full recipe: free, member or admin" on public.recipe_details for select to anon, authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.recipes r where r.id = recipe_id and r.is_published
        and (r.is_free or (select private.has_membership()))
    )
  );
create policy "admins add details" on public.recipe_details for insert to authenticated with check ((select private.is_admin()));
create policy "admins edit details" on public.recipe_details for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins delete details" on public.recipe_details for delete to authenticated using ((select private.is_admin()));

---------------------------------------------------------------- photo uploads

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-images', 'recipe-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;
create policy "admins upload recipe photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-images' and (select private.is_admin()));
create policy "admins see recipe photo records" on storage.objects for select to authenticated
  using (bucket_id = 'recipe-images' and (select private.is_admin()));
