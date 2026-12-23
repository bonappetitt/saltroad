import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/codes";
import { env, optionalEnv } from "@/lib/env";

export type Sale = {
  id: string; created_at: string; product_id: string; subscription_id?: string; email?: string;
  refunded?: boolean; chargedback?: boolean;
};
export type Subscriber = {
  id: string; product_id: string; email?: string; recurrence?: string; status?: string;
  cancelled_at?: string | null; ended_at?: string | null; failed_at?: string | null;
};
export type LicensePurchase = { product_id: string; sale_id: string; subscription_id?: string };

/** Gumroad could not be asked. Never treat this as "paid" or as "not paid". */
export class GumroadUnavailable extends Error {}

const base = () => optionalEnv("GUMROAD_API_BASE") ?? "https://api.gumroad.com/v2";
export const productId = () => env("GUMROAD_PRODUCT_ID");

async function call(path: string, init: RequestInit = {}): Promise<Record<string, unknown> | null> {
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, { ...init, cache: "no-store", signal: AbortSignal.timeout(4000) });
  } catch (e) {
    throw new GumroadUnavailable(`Gumroad request failed: ${(e as Error).name}`);
  }
  const body = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (body?.success === true) return body;
  // Gumroad reports a missing record as success:false, with HTTP 200 or 404 depending on the endpoint.
  if ((res.status === 200 || res.status === 404) && body?.success === false) return null;
  throw new GumroadUnavailable(`Gumroad answered HTTP ${res.status}`);
}

const authorised = (path: string) =>
  call(path, { headers: { Authorization: `Bearer ${env("GUMROAD_ACCESS_TOKEN")}` } });

export async function getSale(id: string): Promise<Sale | null> {
  return ((await authorised(`/sales/${encodeURIComponent(id)}`))?.sale as Sale) ?? null;
}
export async function getSubscriber(id: string): Promise<Subscriber | null> {
  return ((await authorised(`/subscribers/${encodeURIComponent(id)}`))?.subscriber as Subscriber) ?? null;
}
export async function verifyLicense(key: string): Promise<LicensePurchase | null> {
  const body = await call("/licenses/verify", {
    method: "POST",
    body: new URLSearchParams({ product_id: productId(), license_key: key, increment_uses_count: "false" }),
  });
  return (body?.purchase as LicensePurchase) ?? null;
}

/** X-Gumroad-Signature: t=<unix>,v1=<hmac of "<t>.<raw body>">. Sent only to the seller's own Ping URL. */
export function validSignature(header: string, rawBody: string, secret: string, now = Date.now()): boolean {
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2)));
  const t = Number(parts.t);
  if (!parts.v1 || !Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) return false;
  return safeEqual(parts.v1, createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex"));
}
