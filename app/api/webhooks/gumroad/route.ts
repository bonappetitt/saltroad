import { safeEqual } from "@/lib/codes";
import { env, optionalEnv } from "@/lib/env";
import { getSale, productId, validSignature } from "@/lib/gumroad";
import { deliverCode, syncSubscription } from "@/lib/membership";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const maxDuration = 15;

const text = (body: string, status = 200) => new Response(body, { status });

/**
 * Gumroad tells us something changed. The body is used for one thing only: which ids to look up.
 * What actually happened comes from Gumroad's API, so a forged request cannot grant or remove access.
 * Gumroad retries on 500, 502, 503 and 504, and every step here is safe to repeat.
 */
export async function POST(req: Request) {
  if (!safeEqual(new URL(req.url).searchParams.get("key") ?? "", env("GUMROAD_WEBHOOK_KEY"))) return text("forbidden", 403);
  const raw = await req.text();
  if (raw.length > 100_000) return text("too large", 413);

  // Signed only for the Ping URL in Gumroad's settings, not for API resource subscriptions.
  const signature = req.headers.get("x-gumroad-signature"), secret = optionalEnv("GUMROAD_PING_SECRET");
  if (signature && secret && !validSignature(signature, raw, secret)) return text("bad signature", 403);

  const body = new URLSearchParams(raw);
  const get = (k: string) => (body.get(k) ?? "").slice(0, 200) || undefined;
  if (get("product_id") && get("product_id") !== productId()) return text("other product");
  const saleId = get("sale_id");
  let subscriptionId = get("subscription_id");
  if (!saleId && !subscriptionId) return text("nothing to do");

  const log = async (outcome: string, detail = "") => {
    await supabaseAdmin().from("webhook_events").insert({
      resource: get("resource_name") ?? "sale", sale_id: saleId, subscription_id: subscriptionId, outcome, detail,
    });
  };
  try {
    if (saleId) {
      const sale = await getSale(saleId);
      // Trust the sale's own link to a subscription over the one in the request body.
      subscriptionId = sale ? sale.subscription_id : subscriptionId;
      if (!subscriptionId) {
        await log("ignored", sale ? "Sale is not a membership" : "Gumroad does not know this sale");
        return text("ignored");
      }
    }
    const membership = await syncSubscription(subscriptionId!, saleId);
    if (!membership) {
      await log("ignored", "Gumroad does not know this subscription, or it is for another product");
      return text("ignored");
    }
    const code = await deliverCode(membership);
    await log("processed", `Status: ${membership.status}. Code: ${code}.`);
    return text("ok");
  } catch (e) {
    console.error("gumroad webhook", (e as Error).message);
    await log("failed", `${(e as Error).message}. Gumroad will retry.`).catch(() => {});
    return text("try again", 503);
  }
}
