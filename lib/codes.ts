import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

// Crockford base32: no I, L, O or U, so codes survive being read aloud or retyped.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 20; // 100 random bits

export function generateCode(): string {
  const chars = Array.from(randomBytes(LENGTH), (b) => ALPHABET[b & 31]).join("");
  return `SALT-${chars.match(/.{5}/g)!.join("-")}`;
}

export type ParsedCode = { kind: "code" | "license_key"; value: string; hint: string };

/** Tidies what someone typed or pasted. Null means it cannot possibly be a code. */
export function parseCode(input: string): ParsedCode | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^[0-9A-F]{32}$/.test(compact)) {
    const value = compact.match(/.{8}/g)!.join("-"); // the format Gumroad prints on receipts
    return { kind: "license_key", value, hint: value.slice(-4) };
  }
  const body = compact.replace(/^SALT/, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (body.length !== LENGTH || [...body].some((c) => !ALPHABET.includes(c))) return null;
  const value = `SALT-${body.match(/.{5}/g)!.join("-")}`;
  return { kind: "code", value, hint: value.slice(-4) };
}

/** Keyed, so a leaked database alone cannot be used to test guesses. */
export const hashSecret = (value: string) =>
  createHmac("sha256", env("ACTIVATION_CODE_PEPPER")).update(value).digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const digest = (s: string) => createHmac("sha256", "compare").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}
