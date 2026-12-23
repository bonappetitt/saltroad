import type { Metadata } from "next";
import Link from "next/link";
import { register } from "@/app/actions";
import { SimpleForm } from "@/components/form";
import { safePath } from "@/lib/safe-path";

export const metadata: Metadata = { title: "Create an account" };
export default async function Register({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safePath((await searchParams).next, "/activate");
  return (
    <>
      <h1 className="text-4xl">Create your account</h1>
      <p className="mt-3 mb-8 text-ink-soft">Your membership will be linked to this login.</p>
      <SimpleForm action={register} next={next} button="Create account" busy="Creating account…" fields={[
        { name: "name", label: "Name", autoComplete: "name" }, { name: "email", label: "Email", type: "email", autoComplete: "email" },
        { name: "password", label: "Password", type: "password", autoComplete: "new-password", hint: "At least 10 characters." }]} />
      <p className="mt-6">Already have an account? <Link className="link" href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></p>
    </>
  );
}
