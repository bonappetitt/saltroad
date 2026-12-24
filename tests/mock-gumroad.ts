// Stand-in for Gumroad and the email provider, shaped after Gumroad's published source code.
// Run on its own for manual testing: node tests/mock-gumroad.ts
import http from "node:http";
import { pathToFileURL } from "node:url";

export const PRODUCT = "prod_saltroad==";
type Row = Record<string, unknown>;
export const state = { sales: new Map<string, Row>(), subs: new Map<string, Row>(), licenses: new Map<string, string>(),
  hooks: [] as { resource_name: string; post_url: string }[], refuse: "",
  emails: [] as { to: string; text: string }[], down: false, emailDown: false, calls: 0 };

export function purchase(n: string, over: { sub?: Row; sale?: Row } = {}) {
  const sub = { id: `sub_${n}`, product_id: PRODUCT, email: `${n}@example.com`, recurrence: "monthly", status: "alive",
    cancelled_at: null, ended_at: null, failed_at: null, ...over.sub };
  const sale = { id: `sale_${n}`, created_at: new Date().toISOString(), product_id: PRODUCT, subscription_id: sub.id,
    email: sub.email, refunded: false, chargedback: false, ...over.sale };
  const hex = Buffer.from(n.padEnd(16, "x")).toString("hex").slice(0, 32).toUpperCase();
  const license = hex.match(/.{8}/g)!.join("-");
  state.subs.set(sub.id as string, sub); state.sales.set(sale.id as string, sale); state.licenses.set(license, sale.id as string);
  return { sub, sale, license };
}

export const server = http.createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const send = (status: number, o: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
  const url = req.url!;
  if (url === "/resend/emails") {
    if (state.emailDown) return send(500, {});
    state.emails.push(JSON.parse(body)); return send(200, { id: "x" });
  }
  if (url === "/_purchase") { const { n, ...o } = JSON.parse(body); return send(200, purchase(n, o)); }
  if (url === "/_set") { const { kind, id, ...o } = JSON.parse(body); Object.assign((kind === "sub" ? state.subs : state.sales).get(id)!, o); return send(200, {}); }
  if (url === "/_emails") return send(200, state.emails);
  state.calls++;
  if (state.down) return send(500, { success: false });
  if (url === "/v2/licenses/verify") {
    const sale = state.sales.get(state.licenses.get(new URLSearchParams(body).get("license_key")!) ?? "");
    return sale ? send(200, { success: true, uses: 0, purchase: { ...sale, sale_id: sale.id } }) : send(404, { success: false, message: "That license does not exist for the provided product." });
  }
  if (req.headers.authorization !== "Bearer test-token") return send(401, { status: 401 });
  if (url.startsWith("/v2/resource_subscriptions")) {
    if (req.method === "PUT") {
      const hook = Object.fromEntries(new URLSearchParams(body)) as { resource_name: string; post_url: string };
      if (hook.resource_name === state.refuse) return send(200, { success: false, message: "refused" });
      state.hooks.push(hook); return send(200, { success: true, resource_subscription: hook });
    }
    const name = new URL(url, "http://x").searchParams.get("resource_name");
    return send(200, { success: true, resource_subscriptions: state.hooks.filter((h) => h.resource_name === name) });
  }
  const m = url.match(/^\/v2\/(sales|subscribers)\/(.+)$/)!;
  const row = (m[1] === "sales" ? state.sales : state.subs).get(decodeURIComponent(m[2]));
  const name = m[1] === "sales" ? "sale" : "subscriber";
  return row ? send(200, { success: true, [name]: row }) : send(200, { success: false, message: `The ${name} was not found.` });
});
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) server.listen(4010, () => console.log("mock Gumroad on :4010"));
