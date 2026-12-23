import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { generateCode, hashSecret, parseCode } from "@/lib/codes";
import { dietConflicts } from "@/lib/diet-check";
import { addMonths, entitlementFor } from "@/lib/entitlement";
import { validSignature, type Sale, type Subscriber } from "@/lib/gumroad";
import { safePath } from "@/lib/safe-path";
import { readFilters, toQuery, understand } from "@/lib/search";

const now = new Date("2026-03-10T12:00:00Z");
const sub = (o: Partial<Subscriber> = {}): Subscriber => ({ id: "s", product_id: "p", recurrence: "monthly", status: "alive", ...o });
const sale = (o: Partial<Sale> = {}): Sale => ({ id: "x", created_at: "2026-03-01T12:00:00Z", product_id: "p", ...o });

describe("codes", () => {
  test("are unique and well formed", () => {
    const codes = Array.from({ length: 5000 }, generateCode);
    expect(new Set(codes).size).toBe(5000);
    codes.forEach((c) => { expect(c).toMatch(/^SALT(-[0-9A-HJKMNP-TV-Z]{5}){4}$/); expect(parseCode(c)?.value).toBe(c); });
  });
  test("survive messy typing", () => {
    expect(parseCode("  salt-abcde fghjk 1234o i234l ")?.value).toBe("SALT-ABCDE-FGHJK-12340-12341");
    expect(parseCode("85dB562a-c11d4b06 a2335A6b8c079166")).toMatchObject({ kind: "license_key", value: "85DB562A-C11D4B06-A2335A6B-8C079166" });
    for (const bad of ["", "SALT", "hello", "SALT-ABCDE-FGHJK-12340", "SALT-UUUUU-UUUUU-UUUUU-UUUUU"]) expect(parseCode(bad)).toBeNull();
  });
  test("hash is keyed", () => expect(hashSecret("a")).not.toBe(createHmac("sha256", "").update("a").digest("hex")));
});

describe("entitlement", () => {
  const run = (s: Partial<Subscriber>, l: Partial<Sale> | null = {}) => entitlementFor(sub(s), l && sale(l), now);
  test("paid month plus three days", () => expect(run({}).accessUntil.toISOString()).toBe("2026-04-04T12:00:00.000Z"));
  test("yearly", () => expect(run({ recurrence: "yearly" }).accessUntil.toISOString()).toBe("2027-03-04T12:00:00.000Z"));
  test("cancelled keeps the paid period, no grace", () =>
    expect(run({ cancelled_at: "2026-04-01T00:00:00Z", status: "pending_cancellation" })).toEqual({ status: "cancelled", accessUntil: new Date("2026-04-01T00:00:00Z") }));
  test.each([[{ cancelled_at: "2026-03-10T11:59:59Z" }], [{ ended_at: "2026-03-01T00:00:00Z" }], [{ failed_at: "2026-03-09T00:00:00Z" }], [{ status: "failed_payment" }]])(
    "over: %o", (s) => { const r = run(s); expect(r.status).toBe("ended"); expect(r.accessUntil <= now).toBe(true); });
  test.each([[{ refunded: true }], [{ chargedback: true }]])("money returned: %o", (l) => expect(run({}, l)).toEqual({ status: "refunded", accessUntil: now }));
  test("alive with an old or unknown sale gets a three-day lease only", () => {
    expect(run({}, { created_at: "2025-01-01T00:00:00Z" }).accessUntil.toISOString()).toBe("2026-03-13T12:00:00.000Z");
    expect(run({}, null).accessUntil.toISOString()).toBe("2026-03-13T12:00:00.000Z");
    expect(run({ recurrence: "something_new" }).accessUntil.toISOString()).toBe("2026-03-13T12:00:00.000Z");
  });
  test("month ends", () => {
    expect(addMonths(new Date("2026-01-31T10:00:00Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(addMonths(new Date("2026-12-31T10:00:00Z"), 2).toISOString()).toBe("2027-02-28T10:00:00.000Z");
  });
});

test("webhook signature: right key, fresh, untampered", () => {
  const t = Math.floor(now.getTime() / 1000), sig = (s: string, b: string, at = t) => `t=${at},v1=${createHmac("sha256", s).update(`${at}.${b}`).digest("hex")}`;
  const ok = (h: string, b = "a=1") => validSignature(h, b, "k", now.getTime());
  expect(ok(sig("k", "a=1"))).toBe(true);
  for (const h of [sig("x", "a=1"), sig("k", "a=2"), sig("k", "a=1", t - 400), "t=1", "", "garbage"]) expect(ok(h)).toBe(false);
});

test("redirects stay on this site", () => {
  expect(safePath("/recipes?q=a")).toBe("/recipes?q=a");
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:1", "", null, "/a\nb"]) expect(safePath(bad)).toBe("/account");
});

test.each([
  ["vegan noodles under 30 minutes", { text: "noodles", maxMinutes: 30, diets: ["vegan"] }],
  ["gluten free dinner recipes", { text: "dinner", maxMinutes: null, diets: ["gluten-free"] }],
  ["30-min high protein meals", { text: "", maxMinutes: 30, diets: ["high-protein"] }],
  ["meal prep chicken 1 hour", { text: "meal prep chicken", maxMinutes: 60, diets: [] }],
  ["low-fat smoothie", { text: "smoothie", maxMinutes: null, diets: ["lower-fat"] }],
])("understands %s", (q, out) => expect(understand(q)).toEqual(out));

test("filters round-trip and ignore nonsense", () => {
  const f = readFilters({ q: " rice ", cuisine: ["Thai", "Klingon", "Thai"], diet: "vegan", time: "30", page: "2", sort: "x" });
  expect(f).toMatchObject({ q: "rice", cuisine: ["Thai"], diet: ["vegan"], time: 30, page: 2, sort: "relevance" });
  expect(readFilters(Object.fromEntries(new URL(`http://x${toQuery(f)}`).searchParams))).toMatchObject({ q: "rice", cuisine: ["Thai"], time: 30 });
  expect(readFilters({ page: "-4", time: "31" })).toMatchObject({ page: 1, time: null });
});

test("diet checker catches slips and ignores lookalikes", () => {
  expect(dietConflicts(["vegan"], ["butter, melted", "fish sauce", "2 eggs"])).toHaveLength(3);
  expect(dietConflicts(["gluten-free"], ["soy sauce", "plain flour"])).toHaveLength(2);
  expect(dietConflicts(["vegan", "gluten-free", "dairy-free"], ["coconut milk", "cornflour", "almond butter", "eggplant", "buttermilk squash".replace("milk", "nut")])).toEqual([]);
});
