import type { Metadata } from "next";
import { resetPassword } from "@/app/actions";
import { SimpleForm } from "@/components/form";
import { requireViewer } from "@/lib/viewer";
export const metadata: Metadata = { title: "Choose a new password" };
export default async function Reset() {
  await requireViewer("/reset-password");
  return <><h1 className="mb-8 text-4xl">Choose a new password</h1>
    <SimpleForm action={resetPassword} button="Save password" busy="Saving…" fields={[{ name: "password", label: "New password", type: "password", autoComplete: "new-password", hint: "At least 10 characters." }]} /></>;
}
