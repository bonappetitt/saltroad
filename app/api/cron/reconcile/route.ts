import { safeEqual } from "@/lib/codes";
import { env } from "@/lib/env";
import { deliverCode, syncSubscription } from "@/lib/membership";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 60;

/** Daily safety net: re-asks Gumroad about every live subscription, in case a webhook never arrived. */
export async function GET(req: Request) {
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${env("CRON_SECRET")}`)) return new Response("forbidden", { status: 403 });
  const db = supabaseAdmin(), started = new Date(), result = { checked: 0, failed: 0 };

  while (Date.now() - started.getTime() < 45_000) {
    const { data } = await db.from("memberships").select("id, gumroad_subscription_id")
      .eq("source", "gumroad").neq("status", "ended")
      .or(`last_checked_at.is.null,last_checked_at.lt.${started.toISOString()}`)
      .order("last_checked_at", { nullsFirst: true }).limit(10).throwOnError();
    if (!data.length) break;
    await Promise.all(data.map(async (m) => {
      try {
        const synced = await syncSubscription(m.gumroad_subscription_id!);
        if (synced) await deliverCode(synced);
        result.checked++;
      } catch { result.failed++; }
      // Mark as looked at even on failure, so one bad record cannot block the queue. Access is untouched.
      await db.from("memberships").update({ last_checked_at: new Date().toISOString() }).eq("id", m.id);
    }));
  }
  const month = new Date(Date.now() - 30 * 864e5).toISOString();
  await db.from("activation_attempts").delete().lt("created_at", month);
  return Response.json(result, { status: result.failed ? 500 : 200 });
}
