import type { Sale, Subscriber } from "@/lib/gumroad";

// Slack for a renewal charge that is still being retried or a webhook that is running late.
const GRACE_DAYS = 3;
const MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, biannually: 6, yearly: 12, every_two_years: 24 };

const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
export function addMonths(d: Date, n: number): Date {
  const out = new Date(d);
  out.setUTCDate(1);
  out.setUTCMonth(out.getUTCMonth() + n);
  const lastDay = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
  out.setUTCDate(Math.min(d.getUTCDate(), lastDay)); // 31 Jan + 1 month = 28 Feb, not 3 Mar
  return out;
}

export type Entitlement = { status: "active" | "cancelled" | "ended" | "refunded"; accessUntil: Date };

/** What Gumroad's own records say this subscription is worth right now. Pure, so it can be tested exhaustively. */
export function entitlementFor(sub: Subscriber, latestSale: Sale | null, now = new Date()): Entitlement {
  const past = (s?: string | null) => (s && new Date(s) <= now ? new Date(s) : null);
  const over = past(sub.ended_at) ?? past(sub.failed_at) ?? past(sub.cancelled_at);
  if (over) return { status: "ended", accessUntil: over };
  if (["cancelled", "failed_payment", "fixed_subscription_period_ended"].includes(sub.status ?? "")) {
    return { status: "ended", accessUntil: now };
  }
  // chargedback is already false when the seller won the dispute.
  if (latestSale?.refunded || latestSale?.chargedback) return { status: "refunded", accessUntil: now };
  // Gumroad sets cancelled_at to the end of the period already paid for.
  if (sub.cancelled_at) return { status: "cancelled", accessUntil: new Date(sub.cancelled_at) };

  const lease = addDays(now, GRACE_DAYS); // alive at Gumroad this minute, so at least this long
  const months = MONTHS[sub.recurrence ?? ""];
  const paidThrough = latestSale && months ? addDays(addMonths(new Date(latestSale.created_at), months), GRACE_DAYS) : lease;
  return { status: "active", accessUntil: paidThrough > lease ? paidThrough : lease };
}
