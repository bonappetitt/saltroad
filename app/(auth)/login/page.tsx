import type { Metadata } from "next";
import Link from "next/link";
import { login } from "@/app/actions";
import { SimpleForm } from "@/components/form";
import { safePath } from "@/lib/safe-path";

export const metadata: Metadata = { title: "Log in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; link?: string }> }) {
  const p = await searchParams, next = safePath(p.next, "/recipes");
  const problem = p.link === "expired" ? "That link has expired or was already used. Log in, or request a new one."
    : p.link === "browser" ? "Open the reset link in the same browser you asked for it from, or request a new one here." : null;
  return (
    <>
      <h1 className="mb-8 text-4xl">Welcome back</h1>
      {p.link === "confirmed" && <p role="status" className="mb-5 border-l-4 border-good bg-mist px-4 py-3">Your email is confirmed. Log in to continue.</p>}
      {problem && <p role="alert" className="mb-5 border-l-4 border-bad bg-[#fbeeed] px-4 py-3 text-bad">{problem}</p>}
      <SimpleForm action={login} next={next} button="Log in" busy="Logging in…" fields={[
        { name: "email", label: "Email", type: "email", autoComplete: "email" }, { name: "password", label: "Password", type: "password", autoComplete: "current-password" }]} />
      <p className="mt-6 flex flex-wrap justify-between gap-3"><Link className="link" href="/forgot-password">Forgot your password?</Link><Link className="link" href={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
    </>
  );
}
