import Link from "next/link";
import { Pager, pageOf, range } from "@/components/admin-pager";
import { duration } from "@/lib/format";
import { supabaseServer } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/viewer";

export default async function AdminRecipes({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; saved?: string; deleted?: string }> }) {
  await requireAdmin();
  const p = await searchParams, page = pageOf(p.page), q = (p.q ?? "").slice(0, 100);
  let query = (await supabaseServer()).from("recipes").select("id,title,cuisine,total_minutes,is_free,is_published", { count: "exact" }).order("title").range(...range(page));
  if (q) query = query.ilike("title", `%${q.replace(/[%_\\]/g, "\\$&")}%`);
  const { data, count } = await query.throwOnError();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-4xl">Recipes</h1><Link className="btn" href="/admin/recipes/new">Add a recipe</Link></div>
      {(p.saved || p.deleted) && <p role="status" className="mt-4 text-good">{p.saved ? "Recipe saved." : "Recipe deleted."}</p>}
      <form className="mt-6 flex max-w-md gap-2"><input className="field" type="search" name="q" defaultValue={q} aria-label="Search by title" placeholder="Search by title" /><button className="btn-line">Search</button></form>
      <div className="mt-6 overflow-x-auto"><table className="table"><thead><tr><th>Title</th><th>Cuisine</th><th>Total time</th><th>Access</th><th>Status</th></tr></thead><tbody>
        {data.map((r) => <tr key={r.id}><td><Link className="link" href={`/admin/recipes/${r.id}`}>{r.title}</Link></td><td>{r.cuisine}</td><td className="whitespace-nowrap">{duration(r.total_minutes)}</td><td>{r.is_free ? "Free" : "Members"}</td><td>{r.is_published ? "Published" : "Draft"}</td></tr>)}
      </tbody></table></div>
      {!data.length && <p className="mt-6">No recipes match that title.</p>}
      <Pager page={page} total={count ?? 0} base="/admin/recipes" params={{ q }} />
    </>
  );
}
