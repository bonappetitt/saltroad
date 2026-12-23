import type { Metadata } from "next";
import { forgotPassword } from "@/app/actions";
import { SimpleForm } from "@/components/form";
export const metadata: Metadata = { title: "Reset your password" };
export default function Forgot() {
  return <><h1 className="text-4xl">Reset your password</h1><p className="mt-3 mb-8 text-ink-soft">We&rsquo;ll email you a link. Open it in this browser.</p>
    <SimpleForm action={forgotPassword} button="Send reset link" busy="Sending…" fields={[{ name: "email", label: "Email", type: "email", autoComplete: "email" }]} /></>;
}
