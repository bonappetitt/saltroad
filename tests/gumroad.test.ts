// Real route handlers and real database, with Gumroad's API replaced by a local mock.
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { GET as reconcile } from "@/app/api/cron/reconcile/route";
import { POST as webhook } from "@/app/api/webhooks/gumroad/route";
import { activate, issueCode } from "@/lib/membership";
import { connectNotifications } from "@/lib/gumroad";
import { cleanUp, inDays, makeUser, service, subId } from "./helpers";
import { PRODUCT, purchase, server, state } from "./mock-gumroad";

const KEY = process.env.GUMROAD_WEBHOOK_KEY!;
const uid = () => randomUUID().replaceAll("-", "").slice(0, 16);
const ping = (body: Record<string, string>, { key = KEY, headers = {} as Record<string, string> } = {}) =>
  webhook(new Request(`http://x/api/webhooks/gumroad?key=${key}`, { method: "POST", headers, body: new URLSearchParams(body).toString() }));
const row = async (sub: unknown) => (await service.from("memberships").select("*").eq("gumroad_subscription_id", sub as string).maybeSingle()).data;
const codeFor = (email: unknown) => state.emails.findLast((e) => e.to === email)?.text.match(/SALT-[\w-]+/)?.[0];
let paid: string;
const canRead = async (u: Awaited<ReturnType<typeof makeUser>>) => (await u.db.from("recipe_details").select("recipe_id").eq("recipe_id", paid)).data!.length === 1;

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(4010, r));
  paid = (await service.from("recipes").select("id").eq("is_free", false).limit(1).single()).data!.id;
});
beforeEach(() => { state.down = false; state.emailDown = false; });
afterAll(async () => { await cleanUp(); await service.from("memberships").delete().like("gumroad_subscription_id", "sub_%"); server.close(); });

test("buy, receive code, activate, renew, cancel, lapse", async () => {
  const p = purchase(uid()), u = await makeUser();
  expect((await ping({ sale_id: p.sale.id as string, product_id: PRODUCT })).status).toBe(200);
  const code = codeFor(p.sub.email)!;
  expect(code).toBeTruthy();
  expect(JSON.stringify((await service.from("activation_codes").select("*")).data)).not.toContain(code); // never stored
  expect(await canRead(u)).toBe(false);
  expect(await activate(u.id, "1.1.1.1", code.toLowerCase())).toBe("ok");
  expect(await canRead(u)).toBe(true);

  const other = await makeUser();
  expect(await activate(other.id, "1.1.1.2", code)).toBe("invalid");
  expect(await activate(other.id, "1.1.1.2", p.license)).toBe("invalid"); // the receipt key is not a second code
  expect(await canRead(other)).toBe(false);

  const renewal = { ...p.sale, id: `sale_${uid()}`, created_at: inDays(29) };
  state.sales.set(renewal.id, renewal);
  await ping({ sale_id: renewal.id, is_recurring_charge: "true" });
  expect(Date.parse((await row(p.sub.id)).access_until)).toBeGreaterThan(Date.parse(inDays(55)));

  Object.assign(state.subs.get(p.sub.id as string)!, { cancelled_at: inDays(2), status: "pending_cancellation" });
  await ping({ subscription_id: p.sub.id as string, resource_name: "cancellation" });
  expect(await row(p.sub.id)).toMatchObject({ status: "cancelled" });
  expect(await canRead(u)).toBe(true); // paid period not over yet

  Object.assign(state.subs.get(p.sub.id as string)!, { cancelled_at: inDays(-0.01), status: "cancelled" });
  await ping({ subscription_id: p.sub.id as string, resource_name: "subscription_ended" });
  expect(await canRead(u)).toBe(false);

  Object.assign(state.subs.get(p.sub.id as string)!, { cancelled_at: null, status: "alive" });
  await ping({ subscription_id: p.sub.id as string, resource_name: "subscription_restarted" });
  expect(await canRead(u)).toBe(true);
});

test("refund removes access at once and the daily check does not restore it; an old refund is ignored", async () => {
  const p = purchase(uid()), u = await makeUser();
  expect(await activate(u.id, "2.2.2.2", p.license)).toBe("ok"); // licence key route
  Object.assign(state.sales.get(p.sale.id as string)!, { refunded: true });
  await ping({ sale_id: p.sale.id as string, resource_name: "refund" });
  expect(await canRead(u)).toBe(false);
  await service.from("memberships").update({ last_checked_at: null }).eq("gumroad_subscription_id", p.sub.id);
  await reconcile(new Request("http://x", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
  expect(await canRead(u)).toBe(false);

  const next = { ...p.sale, id: `sale_${uid()}`, created_at: inDays(1), refunded: false };
  state.sales.set(next.id, next);
  await ping({ sale_id: next.id });
  expect(await canRead(u)).toBe(true);
  await ping({ sale_id: p.sale.id as string, resource_name: "refund" }); // late duplicate about last month
  expect(await canRead(u)).toBe(true);
});

test("forged webhooks achieve nothing", async () => {
  const fake = { sale_id: `sale_${uid()}`, subscription_id: subId(), product_id: PRODUCT, email: "thief@example.com" };
  expect((await ping(fake, { key: "wrong" })).status).toBe(403);
  expect((await ping(fake, { key: "" })).status).toBe(403);
  const before = state.emails.length;
  expect((await ping(fake)).status).toBe(200); // even with the right key
  expect((await ping({ subscription_id: fake.subscription_id })).status).toBe(200);
  expect(await row(fake.subscription_id)).toBeNull();
  expect(state.emails).toHaveLength(before);
  // A real sale of a different product, dressed up as ours.
  const p = purchase(uid(), { sub: { product_id: "cheap" }, sale: { product_id: "cheap" } });
  await ping({ sale_id: p.sale.id as string, product_id: PRODUCT });
  expect(await row(p.sub.id)).toBeNull();
  // A bogus sale pointed at someone's real subscription must not end or extend it.
  const real = purchase(uid());
  await ping({ sale_id: real.sale.id as string });
  const was = await row(real.sub.id);
  await ping({ sale_id: "nope", subscription_id: real.sub.id as string, refunded: "true", resource_name: "refund" });
  expect((await row(real.sub.id)).status).toBe(was.status);
});

test("signed pings are checked", async () => {
  const p = purchase(uid()), body = { sale_id: p.sale.id as string }, raw = new URLSearchParams(body).toString(), t = Math.floor(Date.now() / 1000);
  const sign = (s: string) => ({ "x-gumroad-signature": `t=${t},v1=${createHmac("sha256", s).update(`${t}.${raw}`).digest("hex")}` });
  expect((await ping(body, { headers: sign("wrong") })).status).toBe(403);
  expect((await ping(body, { headers: sign(process.env.GUMROAD_PING_SECRET!) })).status).toBe(200);
});

test("duplicate deliveries email one code; an email failure is retried with a fresh one", async () => {
  const p = purchase(uid());
  await Promise.all(Array.from({ length: 6 }, () => ping({ sale_id: p.sale.id as string })));
  expect(state.emails.filter((e) => e.to === p.sub.email)).toHaveLength(1);

  const q = purchase(uid());
  state.emailDown = true;
  expect((await ping({ sale_id: q.sale.id as string })).status).toBe(503);
  state.emailDown = false;
  expect((await ping({ sale_id: q.sale.id as string })).status).toBe(200);
  expect(await activate((await makeUser()).id, "3.3.3.3", codeFor(q.sub.email)!)).toBe("ok");
});

test("Gumroad outage: webhook asks for a retry, nobody gains or loses access, no attempt is charged", async () => {
  const p = purchase(uid()), u = await makeUser(), member = await makeUser(), q = purchase(uid());
  await activate(member.id, "4.4.4.4", q.license);
  state.down = true;
  expect((await ping({ sale_id: p.sale.id as string })).status).toBe(503);
  for (let i = 0; i < 7; i++) expect(await activate(u.id, "4.4.4.4", p.license)).toBe("unavailable");
  await service.from("memberships").update({ last_checked_at: null }).eq("gumroad_subscription_id", q.sub.id);
  await reconcile(new Request("http://x", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
  expect(await canRead(member)).toBe(true);
  state.down = false;
  expect(await activate(u.id, "4.4.4.4", p.license)).toBe("ok");
});

test("activation refuses bad input, dead subscriptions, repeats and guessing", async () => {
  const u = await makeUser(), dead = purchase(uid(), { sub: { ended_at: inDays(-1) } });
  expect(await activate(u.id, "5.5.5.5", "hello")).toBe("malformed");
  expect(await activate(u.id, "5.5.5.5", dead.license)).toBe("inactive");
  const good = purchase(uid());
  expect(await activate(u.id, "5.5.5.5", good.license)).toBe("ok");
  expect(await activate(u.id, "5.5.5.5", purchase(uid()).license)).toBe("already_member");
  const g = await makeUser(), out = [];
  for (let i = 0; i < 7; i++) out.push(await activate(g.id, "6.6.6.6", `SALT-AAAAA-AAAAA-AAAAA-AAAA${i}`));
  expect(out).toEqual([...Array(5).fill("invalid"), "rate_limited", "rate_limited"]);
  expect(await activate(g.id, "6.6.6.6", purchase(uid()).license)).toBe("rate_limited");
});

test("a lost renewal webhook is repaired on redemption, reissuing voids the old code, and the daily check needs its secret", async () => {
  const p = purchase(uid());
  await ping({ sale_id: p.sale.id as string });
  const old = codeFor(p.sub.email)!;
  const m = await row(p.sub.id), fresh = await issueCode(m.id);
  await service.from("memberships").update({ access_until: inDays(-1) }).eq("id", m.id);
  expect(await activate((await makeUser()).id, "7.7.7.7", old)).toBe("invalid");
  expect(await activate((await makeUser()).id, "7.7.7.7", fresh)).toBe("ok");
  expect((await reconcile(new Request("http://x"))).status).toBe(403);
});

test("connecting notifications: all eight once, repeatable, refusals and bad tokens reported", async () => {
  const url = "https://shop.example/api/webhooks/gumroad?key=k";
  state.hooks = []; state.refuse = "dispute";
  expect(await connectNotifications(url)).toEqual({ added: 7, refused: ["dispute"] });
  state.refuse = "";
  expect(await connectNotifications(url)).toEqual({ added: 1, refused: [] });
  expect(await connectNotifications(url)).toEqual({ added: 0, refused: [] });
  expect(new Set(state.hooks.map((h) => h.resource_name)).size).toBe(8);
  expect(state.hooks.every((h) => h.post_url === url)).toBe(true);
  const token = process.env.GUMROAD_ACCESS_TOKEN;
  process.env.GUMROAD_ACCESS_TOKEN = "wrong";
  await expect(connectNotifications(url)).rejects.toThrow("HTTP 401");
  process.env.GUMROAD_ACCESS_TOKEN = token;
});
