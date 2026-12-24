// Walks the built site in a browser. Needs: local Supabase, `node tests/mock-gumroad.ts`, `npm start`.
// Run: node --env-file=.env.local tests/e2e.ts [screenshot folder]
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, type Page } from "playwright";
import { createClient } from "@supabase/supabase-js";

const SITE = "http://localhost:3000", shots = process.argv[2];
if (!process.env.NEXT_PUBLIC_SUPABASE_URL!.includes("localhost")) throw new Error("local only");
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const mock = async (path: string, body?: object) => (await fetch(`http://localhost:4010${path}`, { method: "POST", body: JSON.stringify(body ?? {}) })).json();
const ping = (b: Record<string, string>) => fetch(`${SITE}/api/webhooks/gumroad?key=${process.env.GUMROAD_WEBHOOK_KEY}`, { method: "POST", body: new URLSearchParams(b) });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? "/opt/pw-browsers/chromium" });
const problems: string[] = [], emails: string[] = [], subs: string[] = [];
const step = (s: string) => console.log("ok ", s);

async function person(width = 1360) {
  const ctx = await browser.newContext({ viewport: { width, height: 850 }, deviceScaleFactor: shots ? 1.5 : 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) problems.push(`${page.url()}: ${m.text()}`); });
  return page;
}
const shot = async (p: Page, name: string, fullPage = true) => {
  if (!shots) return;
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 90)); } scrollTo(0, 0); });
  await p.waitForLoadState("networkidle");
  await p.screenshot({ path: `${shots}/${name}.png`, fullPage });
};
async function signUp(p: Page, next = "/activate") {
  const email = `e2e-${randomUUID().slice(0, 8)}@example.com`; emails.push(email);
  await p.goto(`${SITE}/register?next=${next}`);
  await p.fill("#name", "Test Cook"); await p.fill("#email", email); await p.fill("#password", "correct horse battery");
  await p.click("main button"); await p.waitForURL((u) => u.pathname === next);
  return email;
}
const PAID = `${SITE}/recipes/street-tacos`, SECRET = "chipotle powder";
const locked = async (p: Page) => { await p.goto(PAID); const html = await p.content(); return !html.includes(SECRET) && (await p.getByText("This one is for members").count()) === 1; };

try {
  const guest = await person();
  await guest.goto(SITE); await shot(guest, "home");
  await guest.fill("#q", "vegan under 30 minutes"); await guest.keyboard.press("Enter"); await guest.waitForURL("**/recipes?q=*");
  await guest.getByText("showing only vegan and ready within 30 min").waitFor(); await shot(guest, "search", false);
  await guest.locator("aside .lg\\:block").getByLabel("Snacks").check(); await guest.waitForURL("**meal=snack**");
  await guest.getByLabel("Remove filter: Snacks").click(); await guest.waitForURL((u) => !u.search.includes("meal="));
  await guest.goto(`${SITE}/recipes?q=xylophone`); await guest.getByText("Nothing matches all of that").waitFor();
  step("home, search, filters");

  await guest.goto(`${SITE}/recipes/shakshuka`); await guest.getByText("Make six wells").waitFor(); await shot(guest, "recipe");
  assert(await locked(guest), "guest must not see a paid recipe"); await shot(guest, "locked", false);
  for (const [k, v] of [["RSC", "1"], ["x-middleware-subrequest", "proxy:proxy:proxy"]]) assert(!(await (await fetch(PAID, { headers: { [k]: v } })).text()).includes(SECRET));
  for (const path of ["/admin", "/admin/codes", "/admin/members", "/admin/recipes/new"]) { const r = await guest.goto(SITE + path); assert(!(await guest.content()).includes("Overview"), path); assert.equal(r!.status(), 404, path); }
  step("free recipe open, paid recipe and admin closed to guests");

  const buyer = await person(), who = randomUUID().replaceAll("-", "").slice(0, 16);
  await signUp(buyer);
  assert(await locked(buyer), "an account alone is not access");
  await buyer.goto(`${SITE}/activate`); await buyer.fill("#code", "SALT-AAAAA-AAAAA-AAAAA-AAAAA"); await buyer.click("main button");
  await buyer.getByText("isn’t valid or has already been used").waitFor(); await shot(buyer, "activate", false);
  const { sub, sale } = await mock("/_purchase", { n: who }); subs.push(sub.id);
  assert.equal((await ping({ sale_id: sale.id })).status, 200);
  const code = (await mock("/_emails")).findLast((e: { to: string }) => e.to === sub.email).text.match(/SALT-[\w-]+/)[0];
  await buyer.fill("#code", code); await buyer.click("main button"); await buyer.waitForURL("**/account?welcome=1");
  await buyer.getByRole("heading", { name: "You’re in" }).waitFor(); await shot(buyer, "account", false);
  await buyer.goto(PAID); await buyer.getByText(SECRET).waitFor();
  step("buy, receive code, activate, read");

  const copycat = await person(); await signUp(copycat);
  await copycat.fill("#code", code); await copycat.click("main button"); await copycat.getByText("already been used").waitFor();
  step("second person cannot reuse the code");

  const soon = new Date(Date.now() + 5 * 864e5).toISOString();
  await mock("/_set", { kind: "sub", id: sub.id, cancelled_at: soon, status: "pending_cancellation" });
  await ping({ subscription_id: sub.id, resource_name: "cancellation" });
  await buyer.goto(`${SITE}/account`); await buyer.getByText("Cancelled. You can keep cooking until").waitFor();
  assert(!(await locked(buyer)));
  await db.from("memberships").update({ access_until: new Date(Date.now() - 1000).toISOString() }).eq("gumroad_subscription_id", sub.id);
  assert(await locked(buyer), "expired member must lose access on the next page load");
  step("cancelled keeps the paid period, then access ends by itself");

  const boss = await person(), bossMail = await signUp(boss, "/recipes");
  await db.from("profiles").update({ role: "admin" }).eq("email", bossMail);
  await boss.goto(`${SITE}/admin`); await boss.getByText("Latest from Gumroad").waitFor(); await boss.click("text=Connect Gumroad"); await boss.getByText("Connected. Gumroad will now").waitFor(); await shot(boss, "admin");
  await boss.goto(`${SITE}/admin/codes`); await boss.fill('main [name="days"]', "14"); await boss.fill('main [name="note"]', "e2e gift"); await boss.click("text=Create codes");
  const gift = (await boss.locator("pre").innerText()).trim(); await shot(boss, "admin-codes", false);
  await copycat.goto(`${SITE}/activate`); await copycat.fill("#code", gift); await copycat.click("main button"); await copycat.waitForURL("**/account?welcome=1");
  await boss.goto(`${SITE}/admin/codes?status=redeemed`); await boss.getByText("e2e gift").first().waitFor();
  await boss.goto(`${SITE}/admin/members?q=${emails[1]}`); await boss.getByRole("cell", { name: "Active", exact: true }).waitFor(); await shot(boss, "admin-members", false);
  boss.on("dialog", (d) => d.accept()); await boss.getByRole("button", { name: "Pause" }).click(); await boss.getByText("Paused by you").waitFor();
  assert(await locked(copycat), "paused by admin");
  await boss.getByRole("button", { name: "Restore" }).click(); await boss.getByRole("cell", { name: "Active", exact: true }).waitFor();
  assert(!(await locked(copycat)));
  step("admin: gift code, redemption shown, pause and restore");

  await boss.goto(`${SITE}/admin/recipes/new`);
  const t = `Zanzibar Test Curry ${Date.now()}`;
  await boss.fill('main [name="title"]', t); await boss.fill('main [name="description"]', "Temporary."); await boss.selectOption('[name="cuisine"]', "African");
  await boss.fill('main [name="ingredients"]', "200 g | butter\n1 | testfruit"); await boss.fill('main [name="steps"]', "Stir.\nServe.");
  await boss.getByLabel("Vegan", { exact: true }).check(); await boss.setInputFiles('[name="photo"]', "public/recipes/guacamole.webp");
  await boss.fill('main [name="calories"]', "300"); await boss.click("text=Save recipe");
  await boss.getByText("does not look vegan").waitFor();
  assert.equal(await boss.inputValue('[name="title"]'), t, "an error must not wipe the form");
  await boss.fill('main [name="ingredients"]', "200 g | tofu\n1 | testfruit"); await boss.click("text=Save recipe"); await boss.getByText("Say where the nutrition figures come from").waitFor();
  await boss.fill('main [name="nutrition_source"]', "Test kitchen"); await boss.click("text=Save recipe"); await boss.waitForURL("**saved=1");
  await copycat.goto(`${SITE}/recipes?q=testfruit`); await copycat.getByRole("link", { name: t }).click(); await copycat.getByText("300 kcal").waitFor();
  const img = copycat.locator("article header img"); await img.evaluate((i: HTMLImageElement) => i.decode()); assert((await img.evaluate((i: HTMLImageElement) => i.naturalWidth)) > 100, "uploaded photo shows");
  await boss.fill('main [name="q"]', "Zanzibar Test"); await boss.click("main form button"); await boss.getByRole("link", { name: t }).click(); await shot(boss, "admin-edit");
  await boss.getByText("Delete this recipe").click(); await boss.waitForURL("**deleted=1");
  step("admin: add with photo upload, validation, search, delete");

  await buyer.goto(`${SITE}/account`); await buyer.click("text=Log out"); await buyer.waitForURL(`${SITE}/`);
  await buyer.goto(`${SITE}/account`); assert(buyer.url().includes("/login?next=%2Faccount"));
  await buyer.fill("#email", emails[0]); await buyer.fill("#password", "wrong"); await buyer.click("main button"); await buyer.getByText("don’t match").waitFor();
  await buyer.fill("#password", "correct horse battery"); await buyer.click("main button"); await buyer.waitForURL("**/account");
  await buyer.goto(`${SITE}/login?next=//evil.example`); assert(!(await buyer.content()).includes("evil.example\""));
  step("log out, log in, safe redirect");

  const phone = await person(390);
  for (const [path, name] of [["/", "m-home"], ["/recipes", "m-recipes"], ["/recipes/shakshuka", "m-recipe"], ["/membership", "m-membership"], ["/register", "m-register"]]) {
    await phone.goto(SITE + path); await shot(phone, name);
    const over = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 0, `${path} scrolls sideways by ${over}px`);
  }
  await guest.goto(`${SITE}/membership`); await shot(guest, "membership"); await guest.goto(`${SITE}/credits`); await guest.goto(`${SITE}/login`); await shot(guest, "login", false);
  step("phone layouts");
  assert.deepEqual(problems, [], "browser errors");
  console.log("ALL PASSED");
} finally {
  await browser.close();
  const { data } = await db.from("profiles").select("id").in("email", emails);
  for (const { id } of data ?? []) { await db.from("memberships").delete().eq("user_id", id); await db.auth.admin.deleteUser(id); }
  await db.from("memberships").delete().in("gumroad_subscription_id", subs);
}
