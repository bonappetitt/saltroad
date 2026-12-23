import type { Metadata } from "next";
import Link from "next/link";
import { logout, refreshMembership } from "@/app/actions";
import { day } from "@/lib/format";
import type { Membership } from "@/lib/membership";
import { requireViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "My account" };

function describe(m: Membership): string {
  if (m.revoked_by_admin) return "Your access has been paused by our team. Please contact us.";
  if (m.status === "refunded") return "This membership was refunded, so access has ended.";
  if (m.status === "ended" || !m.access_until || new Date(m.access_until) <= new Date()) return `Your membership ended on ${day(m.access_until)}.`;
  if (m.status === "cancelled") return `Cancelled. You can keep cooking until ${day(m.access_until)}.`;
  return m.source === "gumroad" ? "Active, and renewing through Gumroad." : `Complimentary access until ${day(m.access_until)}.`;
}

export default async function Account({ searchParams }: { searchParams: Promise<{ welcome?: string; check?: string }> }) {
  const viewer = await requireViewer("/account");
  const p = await searchParams, m = viewer.memberships[0];
  return (
    <div className="wrap max-w-3xl pt-14">
      <h1 className="text-4xl">{p.welcome && viewer.isMember ? "You’re in. Welcome to Saltroad." : viewer.name ? `Hello, ${viewer.name}` : "My account"}</h1>
      <p className="mt-3 text-ink-soft">{viewer.email}</p>
      <section className="mt-10 bg-mist p-6">
        <h2 className="text-2xl">Membership</h2>
        <p className="mt-3 text-lg">{m ? describe(m) : "You don’t have a membership yet."}</p>
        {p.check && <p role="status" className="mt-2">{p.check === "failed" ? "We couldn’t reach Gumroad just now. Please try again in a minute." : "Checked with Gumroad. This is up to date."}</p>}
        <div className="mt-6 flex flex-wrap gap-3">
          {viewer.isMember ? <Link className="btn" href="/recipes">Browse recipes</Link> : <><Link className="btn-gold" href="/membership">{m ? "Rejoin" : "See membership"}</Link><Link className="btn-line" href="/activate">Enter a code</Link></>}
          {m?.source === "gumroad" && <a className="btn-line" href="https://gumroad.com/library">Manage on Gumroad</a>}
          {m?.source === "gumroad" && !viewer.isMember && <form action={refreshMembership}><button className="btn-line">I&rsquo;ve paid. Check again</button></form>}
        </div>
      </section>
      <form action={logout} className="mt-10"><button className="link">Log out</button></form>
    </div>
  );
}
