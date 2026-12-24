import Link from "next/link";
import { ConnectGumroad } from "@/components/admin-forms";
import { emailConfigured } from "@/lib/email";
import { optionalEnv } from "@/lib/env";
import { supabaseServer } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/viewer";

const when = (s: string) => new Date(s).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function Overview() {
  await requireAdmin();
  const db = await supabaseServer(), now = new Date(), month = new Date(now.getTime() - 30 * 864e5).toISOString();
  const count = { count: "exact" as const, head: true };
  const live = () => db.from("memberships").select("id", count).not("user_id", "is", null).gt("access_until", now.toISOString()).eq("revoked_by_admin", false).in("status", ["active", "cancelled"]);
  const [active, leaving, waiting, redeemed, recipes, events] = await Promise.all([
    live(), live().eq("status", "cancelled"),
    db.from("memberships").select("id", count).is("user_id", null).eq("source", "gumroad").in("status", ["active", "cancelled"]).gt("access_until", now.toISOString()),
    db.from("activation_codes").select("id", count).eq("status", "redeemed").gt("redeemed_at", month),
    db.from("recipes").select("id", count).eq("is_published", true),
    db.from("webhook_events").select("*").order("received_at", { ascending: false }).limit(15),
  ]);
  const missing = [
    !optionalEnv("GUMROAD_ACCESS_TOKEN") && "GUMROAD_ACCESS_TOKEN: purchases can’t be verified, so nobody can activate a paid membership.",
    !optionalEnv("GUMROAD_PRODUCT_ID") && "GUMROAD_PRODUCT_ID: purchases can’t be matched to your product.",
    !optionalEnv("GUMROAD_WEBHOOK_KEY") && "GUMROAD_WEBHOOK_KEY: Gumroad’s notifications are being refused.",
    !optionalEnv("CRON_SECRET") && "CRON_SECRET: the daily membership check can’t run.",
    !emailConfigured() && "RESEND_API_KEY and EMAIL_FROM: codes aren’t emailed. Customers can still use the licence key on their Gumroad receipt.",
  ].filter((x): x is string => Boolean(x));
  const canConnect = ["GUMROAD_ACCESS_TOKEN", "GUMROAD_PRODUCT_ID", "GUMROAD_WEBHOOK_KEY"].every(optionalEnv);
  return (
    <>
      <h1 className="text-4xl">Overview</h1>
      {missing.length > 0 && <div className="mt-6 border-l-4 border-gold bg-mist p-4"><p className="font-semibold">Finish setting up</p><ul className="mt-1 list-disc pl-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      <dl className="mt-8 grid grid-cols-2 gap-y-8 lg:grid-cols-5">
        {[["Active members", active.count, "/admin/members"], ["Cancelled, access ending", leaving.count, "/admin/members"], ["Paid, not yet activated", waiting.count, "/admin/codes?status=available"], ["Codes redeemed, 30 days", redeemed.count, "/admin/codes?status=redeemed"], ["Published recipes", recipes.count, "/admin/recipes"]].map(([l, n, h]) => (
          <div key={l as string}><dt className="text-[15px] text-ink-soft">{l}</dt><dd className="font-display text-4xl font-bold tabular-nums"><Link className="hover:underline" href={h as string}>{n ?? "–"}</Link></dd></div>
        ))}
      </dl>
      {canConnect && <section className="mt-14"><h2 className="text-2xl">Gumroad notifications</h2>
        <p className="mt-2 max-w-prose text-ink-soft">Press this once after setting up, and again if your web address changes. It is safe to repeat.</p><ConnectGumroad /></section>}
      <h2 className="mt-14 text-2xl">Latest from Gumroad</h2>
      {!events.data?.length ? <p className="mt-3 text-ink-soft">Nothing yet. Notifications appear here after the first sale.</p> : (
        <div className="mt-4 overflow-x-auto"><table className="table"><thead><tr><th>Received (UTC)</th><th>Type</th><th>Outcome</th><th>Detail</th></tr></thead><tbody>
          {events.data.map((e) => <tr key={e.id}><td className="whitespace-nowrap tabular-nums">{when(e.received_at)}</td><td>{e.resource}</td><td className={e.outcome === "failed" ? "text-bad" : ""}>{e.outcome}</td><td>{e.detail}</td></tr>)}
        </tbody></table></div>
      )}
    </>
  );
}
