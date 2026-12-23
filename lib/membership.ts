import "server-only";
import { generateCode, hashSecret, parseCode } from "@/lib/codes";
import { emailConfigured, sendActivationCode } from "@/lib/email";
import { entitlementFor } from "@/lib/entitlement";
import { getSale, getSubscriber, productId, verifyLicense, type Sale } from "@/lib/gumroad";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type Membership = {
  id: string; user_id: string | null; source: "gumroad" | "complimentary"; status: string;
  access_until: string | null; revoked_by_admin: boolean; gumroad_subscription_id: string | null;
  buyer_email: string | null; last_sale_id: string | null; last_checked_at: string | null;
};

/**
 * Copies the truth about one subscription from Gumroad's API into our database. Every path that can
 * grant or remove paid access (webhook, licence key, daily check, refresh button) goes through here,
 * so no input from a customer or a webhook body is ever believed directly.
 */
export async function syncSubscription(subscriptionId: string, saleHint?: string): Promise<Membership | null> {
  const db = supabaseAdmin();
  const { data: existing } = await db.from("memberships").select("last_sale_id")
    .eq("gumroad_subscription_id", subscriptionId).maybeSingle().throwOnError();
  const saleIds = [...new Set([saleHint, existing?.last_sale_id].filter((x): x is string => Boolean(x)))];
  const [sub, ...sales] = await Promise.all([getSubscriber(subscriptionId), ...saleIds.map(getSale)]);
  if (!sub || sub.product_id !== productId()) return null;

  const latest = sales
    .filter((s): s is Sale => s?.product_id === productId() && s.subscription_id === subscriptionId)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0] ?? null;
  const { status, accessUntil } = entitlementFor(sub, latest);

  const { data } = await db.from("memberships").upsert({
    gumroad_subscription_id: subscriptionId, source: "gumroad", status,
    access_until: accessUntil.toISOString(), last_checked_at: new Date().toISOString(),
    ...(sub.email && { buyer_email: sub.email }),
    ...(latest && { last_sale_id: latest.id, last_sale_at: latest.created_at }),
  }, { onConflict: "gumroad_subscription_id" }).select().single().throwOnError();
  return data as Membership;
}

/** Creates a fresh code and voids any unused one. The plain code exists only in the return value. */
export async function issueCode(membershipId: string): Promise<string> {
  const db = supabaseAdmin();
  await db.from("activation_codes").update({ status: "void" })
    .eq("membership_id", membershipId).eq("status", "available").throwOnError();
  const code = generateCode();
  await db.from("activation_codes")
    .insert({ membership_id: membershipId, code_hash: hashSecret(code), code_hint: code.slice(-4) }).throwOnError();
  return code;
}

/** Emails a code for a new purchase, once. If sending fails the code is voided and the webhook retried. */
export async function deliverCode(m: Membership): Promise<"sent" | "not needed" | "email not configured"> {
  if (m.user_id || !m.buyer_email || !["active", "cancelled"].includes(m.status)) return "not needed";
  if (!emailConfigured()) return "email not configured"; // the licence key on the Gumroad receipt still works
  const db = supabaseAdmin();
  const { count } = await db.from("activation_codes").select("id", { count: "exact", head: true })
    .eq("membership_id", m.id).neq("status", "void").throwOnError();
  if (count) return "not needed";
  const code = generateCode(), code_hash = hashSecret(code);
  const { error } = await db.from("activation_codes").insert({ membership_id: m.id, code_hash, code_hint: code.slice(-4) });
  if (error?.code === "23505") return "not needed"; // a parallel delivery got there first
  if (error) throw error;
  try {
    await sendActivationCode(m.buyer_email, code);
  } catch (e) {
    await db.from("activation_codes").update({ status: "void" }).eq("code_hash", code_hash);
    throw e;
  }
  return "sent";
}

export type ActivationResult = "ok" | "malformed" | "invalid" | "inactive" | "rate_limited" | "already_member" | "unavailable";

export async function activate(userId: string, ip: string, input: string): Promise<ActivationResult> {
  const parsed = parseCode(input);
  if (!parsed) return "malformed";
  const db = supabaseAdmin();

  const { count } = await db.from("memberships").select("id", { count: "exact", head: true }).eq("user_id", userId)
    .gt("access_until", new Date().toISOString()).eq("revoked_by_admin", false).in("status", ["active", "cancelled"]).throwOnError();
  if (count) return "already_member"; // do not waste the code

  const { data: attempt } = await db.rpc("begin_activation_attempt", { p_user: userId, p_ip_hash: hashSecret(`ip:${ip}`) }).throwOnError();
  if (attempt === null) return "rate_limited";

  let result: ActivationResult;
  try {
    result = parsed.kind === "code" ? await redeemCode(parsed.value, userId) : await redeemLicense(parsed.value, parsed.hint, userId);
  } catch (e) {
    console.error("activation failed", (e as Error).message);
    await db.from("activation_attempts").delete().eq("id", attempt); // our fault, not a wrong guess
    return "unavailable";
  }
  if (result === "ok") await db.from("activation_attempts").update({ succeeded: true }).eq("id", attempt);
  return result;
}

async function redeemCode(code: string, userId: string): Promise<ActivationResult> {
  const db = supabaseAdmin(), p_code_hash = hashSecret(code);
  const redeem = async () => (await db.rpc("redeem_code", { p_code_hash, p_user: userId }).throwOnError()).data as ActivationResult;
  const first = await redeem();
  if (first !== "inactive") return first;
  // Our copy says lapsed. A renewal webhook may have gone missing, so ask Gumroad before refusing.
  const { data } = await db.from("activation_codes").select("memberships(gumroad_subscription_id)").eq("code_hash", p_code_hash).single().throwOnError();
  const sub = (data.memberships as unknown as { gumroad_subscription_id: string | null }).gumroad_subscription_id;
  if (!sub) return first;
  await syncSubscription(sub);
  return redeem();
}

async function redeemLicense(key: string, hint: string, userId: string): Promise<ActivationResult> {
  const purchase = await verifyLicense(key);
  if (!purchase?.subscription_id || purchase.product_id !== productId()) return "invalid";
  const m = await syncSubscription(purchase.subscription_id, purchase.sale_id);
  if (!m) return "invalid";
  const { data } = await supabaseAdmin().rpc("redeem_license", {
    p_membership: m.id, p_key_hash: hashSecret(key), p_hint: hint, p_user: userId,
  }).throwOnError();
  return data as ActivationResult;
}
