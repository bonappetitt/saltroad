import "server-only";
import { env, optionalEnv, siteUrl } from "@/lib/env";

export const emailConfigured = () => Boolean(optionalEnv("RESEND_API_KEY") && optionalEnv("EMAIL_FROM"));

export async function sendActivationCode(to: string, code: string) {
  const link = `${siteUrl()}/activate`;
  const res = await fetch(`${optionalEnv("RESEND_API_BASE") ?? "https://api.resend.com"}/emails`, {
    method: "POST",
    signal: AbortSignal.timeout(4000),
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("EMAIL_FROM"), to, subject: "Your Saltroad activation code",
      text: `Thank you for joining Saltroad.\n\nYour activation code:\n${code}\n\nCreate an account or log in, then enter it here:\n${link}\n\nThe code works once and links your membership to that account.`,
    }),
  });
  if (!res.ok) throw new Error(`Email provider answered HTTP ${res.status}`);
}
