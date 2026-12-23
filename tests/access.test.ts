// Attacks the database directly with the public key, as someone skipping the website would.
import { afterAll, beforeAll, expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import { anon, cleanUp, inDays, makeAdmin, makeUser, membership, service, type TestUser } from "./helpers";

let paid: string, free: string, visitor: TestUser, admin: TestUser;
const canRead = async (db: TestUser["db"], id: string) =>
  ((await db.from("recipe_details").select("ingredients").eq("recipe_id", id)).data ?? []).length === 1;

beforeAll(async () => {
  const { data } = await service.from("recipes").select("id,is_free");
  paid = data!.find((r) => !r.is_free)!.id;
  free = data!.find((r) => r.is_free)!.id;
  [visitor, admin] = await Promise.all([makeUser(), makeAdmin()]);
});
afterAll(cleanUp);

test("anyone can read free recipes and cards, nobody unpaid can read a paid recipe", async () => {
  for (const db of [anon(), visitor.db]) {
    expect(await canRead(db, free)).toBe(true);
    expect(await canRead(db, paid)).toBe(false);
    const all = await db.from("recipe_details").select("recipe_id, recipes!inner(is_free)");
    expect(all.data!.every((r) => (r.recipes as unknown as { is_free: boolean }).is_free)).toBe(true);
  }
});

test("search never returns ingredients or steps", async () => {
  const { data, error } = await anon().rpc("search_recipes", { q: "prunes" });
  expect(error).toBeNull();
  expect(data[0].slug).toBe("lamb-tagine-prunes");
  expect(Object.keys(data[0])).not.toEqual(expect.arrayContaining(["ingredients"]));
  expect(JSON.stringify(data)).not.toContain("shoulder, in");
});

test.each([
  ["active", { status: "active" }, true],
  ["cancelled, still inside the paid period", { status: "cancelled", access_until: inDays(3) }, true],
  ["cancelled, period over", { status: "cancelled", access_until: inDays(-0.001) }, false],
  ["expired because no renewal arrived", { status: "active", access_until: inDays(-0.001) }, false],
  ["ended", { status: "ended", access_until: inDays(5) }, false],
  ["refunded", { status: "refunded", access_until: inDays(5) }, false],
  ["revoked by admin", { revoked_by_admin: true }, false],
])("membership %s -> access %s", async (_name, fields, expected) => {
  const u = await makeUser();
  await membership({ user_id: u.id, ...(fields as object) });
  expect(await canRead(u.db, paid)).toBe(expected);
});

test("access disappears at the exact moment the date passes, with nothing running", async () => {
  const u = await makeUser();
  await membership({ user_id: u.id, access_until: new Date(Date.now() + 2500).toISOString() });
  expect(await canRead(u.db, paid)).toBe(true);
  await new Promise((r) => setTimeout(r, 3000));
  expect(await canRead(u.db, paid)).toBe(false);
});

test("a member cannot promote themselves, forge a membership or read other people's data", async () => {
  const sneaky = await makeUser({ role: "admin", display_name: "x" });
  const { data: me } = await sneaky.db.from("profiles").select("role");
  expect(me).toEqual([{ role: "member" }]); // only own row, metadata role ignored
  expect((await sneaky.db.from("profiles").update({ role: "admin" }).eq("id", sneaky.id)).error?.code).toBe("42501");
  expect((await sneaky.db.from("profiles").update({ display_name: "Ada" }).eq("id", sneaky.id)).error).toBeNull();

  const m = await membership({ user_id: sneaky.id, access_until: inDays(-1) });
  const forge = { user_id: sneaky.id, source: "complimentary", grant_days: 99, access_until: inDays(99) };
  expect((await sneaky.db.from("memberships").insert(forge)).error?.code).toBe("42501");
  expect((await sneaky.db.from("memberships").update({ access_until: inDays(99) }).eq("id", m.id)).error?.code).toBe("42501");
  await membership({ user_id: visitor.id, access_until: inDays(-1) });
  expect((await sneaky.db.from("memberships").select("user_id")).data).toEqual([{ user_id: sneaky.id }]);
  for (const t of ["activation_codes", "webhook_events"]) expect((await sneaky.db.from(t).select("*")).data).toEqual([]);
  expect((await sneaky.db.from("activation_attempts").select("*")).error?.code).toBe("42501");
  for (const t of ["profiles", "memberships", "activation_codes"]) expect((await anon().from(t).select("*")).error?.code).toBe("42501");
});

test("redemption functions cannot be called from a browser", async () => {
  for (const db of [anon(), visitor.db, admin.db]) {
    expect((await db.rpc("redeem_code", { p_code_hash: "x", p_user: visitor.id })).error?.code).toBe("42501");
    expect((await db.rpc("redeem_license", { p_membership: randomUUID(), p_key_hash: "x", p_hint: "x", p_user: visitor.id })).error?.code).toBe("42501");
    expect((await db.rpc("begin_activation_attempt", { p_user: visitor.id, p_ip_hash: "x" })).error?.code).toBe("42501");
  }
});

test("twelve accounts race for one code: exactly one wins", async () => {
  const users = await Promise.all(Array.from({ length: 12 }, () => makeUser()));
  const m = await membership();
  const hash = randomUUID();
  await service.from("activation_codes").insert({ membership_id: m.id, code_hash: hash, code_hint: "TEST" }).throwOnError();
  const results = await Promise.all(users.map((u) => service.rpc("redeem_code", { p_code_hash: hash, p_user: u.id })));
  expect(results.filter((r) => r.data === "ok")).toHaveLength(1);
  expect(results.filter((r) => r.data === "invalid")).toHaveLength(11);
  const access = await Promise.all(users.map((u) => canRead(u.db, paid)));
  expect(access.filter(Boolean)).toHaveLength(1);
});

test("a code for a dead subscription is refused without being burned; a comp code starts its clock on redemption", async () => {
  const u = await makeUser();
  const dead = await membership({ status: "ended", access_until: inDays(-1) });
  const h1 = randomUUID(), h2 = randomUUID();
  await service.from("activation_codes").insert({ membership_id: dead.id, code_hash: h1, code_hint: "TEST" }).throwOnError();
  expect((await service.rpc("redeem_code", { p_code_hash: h1, p_user: u.id })).data).toBe("inactive");
  expect((await service.from("activation_codes").select("status").eq("code_hash", h1).single()).data!.status).toBe("available");

  const comp = await membership({ source: "complimentary", gumroad_subscription_id: null, access_until: null, grant_days: 7 });
  await service.from("activation_codes").insert({ membership_id: comp.id, code_hash: h2, code_hint: "TEST" }).throwOnError();
  expect((await service.rpc("redeem_code", { p_code_hash: h2, p_user: u.id })).data).toBe("ok");
  const { data } = await u.db.from("memberships").select("access_until").single();
  expect(Math.round((Date.parse(data!.access_until) - Date.now()) / 864e5)).toBe(7);
  await service.from("memberships").delete().eq("id", dead.id);
});

test("guessing is limited to five misses per account, even in parallel", async () => {
  const u = await makeUser();
  const tries = await Promise.all(Array.from({ length: 15 }, () => service.rpc("begin_activation_attempt", { p_user: u.id, p_ip_hash: u.id })));
  expect(tries.filter((t) => t.data !== null)).toHaveLength(5);
});

test("only admins can write recipes; drafts stay hidden", async () => {
  const slug = `test-${randomUUID()}`;
  const card = { slug, title: "Test", description: "d", cuisine: "Thai", region: "", meal_types: ["lunch"], dietary_tags: [], collections: [],
    difficulty: "easy", prep_minutes: 1, cook_minutes: 1, rest_minutes: 0, servings: 1, image_url: "/x.webp", image_alt: "", photo_credit: "",
    photo_credit_url: "", photo_license: "", is_free: true, is_published: false };
  const details = { ingredients: [{ amount: "1", item: "zanzibarberry" }], steps: ["Eat."] };
  expect((await visitor.db.rpc("save_recipe", { p_id: null, p_card: card, p_details: details })).error?.code).toBe("42501");
  expect((await visitor.db.rpc("save_recipe", { p_id: free, p_card: card, p_details: details })).error?.code).toBe("42501");
  expect((await visitor.db.from("recipes").update({ is_free: true }).eq("id", paid).select()).data).toEqual([]);
  expect((await visitor.db.from("recipes").delete().eq("id", paid).select()).data).toEqual([]);

  const saved = await admin.db.rpc("save_recipe", { p_id: null, p_card: card, p_details: details });
  expect(saved.error).toBeNull();
  expect(await canRead(anon(), saved.data)).toBe(false);
  expect((await anon().from("recipes").select("id").eq("slug", slug)).data).toEqual([]);
  expect((await anon().rpc("search_recipes", { q: "zanzibarberry" })).data).toEqual([]);
  await admin.db.rpc("save_recipe", { p_id: saved.data, p_card: { ...card, is_published: true }, p_details: details }).throwOnError();
  expect((await anon().rpc("search_recipes", { q: "zanzibarberry" })).data).toHaveLength(1);

  const unsourced = await admin.db.rpc("save_recipe", { p_id: saved.data, p_card: card, p_details: { ...details, nutrition: { calories: 1 } } });
  expect(unsourced.error?.message).toContain("nutrition_needs_source");
  expect((await admin.db.from("recipes").delete().eq("id", saved.data).select()).data).toHaveLength(1);
});

test("only admins can upload photos", async () => {
  const file = new Blob([new Uint8Array(20)], { type: "image/png" }), name = `${randomUUID()}.png`;
  for (const db of [anon(), visitor.db]) expect((await db.storage.from("recipe-images").upload(name, file)).error).not.toBeNull();
  expect((await admin.db.storage.from("recipe-images").upload(name, file)).error).toBeNull();
  expect((await admin.db.storage.from("recipe-images").upload(`${name}.svg`, new Blob(["<svg/>"], { type: "image/svg+xml" }))).error).not.toBeNull();
  await service.storage.from("recipe-images").remove([name]);
});
