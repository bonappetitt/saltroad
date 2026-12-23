import type { Metadata } from "next";
import Link from "next/link";
import { activateCode } from "@/app/actions";
import { SimpleForm } from "@/components/form";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Activate your membership" };

export default async function Activate() {
  const viewer = await getViewer();
  return (
    <div className="wrap max-w-xl pt-14">
      <h1 className="text-4xl">Activate your membership</h1>
      {!viewer ? (
        <>
          <p className="mt-4 text-lg">First, create an account or log in. Your code will be linked to it, so you only enter the code once.</p>
          <div className="mt-7 flex flex-wrap gap-3"><Link className="btn" href="/register?next=/activate">Create an account</Link><Link className="btn-line" href="/login?next=/activate">Log in</Link></div>
        </>
      ) : viewer.isMember ? (
        <><p className="mt-4 text-lg">Your membership is already active on {viewer.email}. There&rsquo;s nothing else to do.</p><Link className="btn mt-7" href="/recipes">Browse recipes</Link></>
      ) : (
        <>
          <p className="mt-4 mb-8 text-lg">Enter the code from your email, or the licence key from your Gumroad receipt. It will be linked to <strong>{viewer.email}</strong>.</p>
          <SimpleForm action={activateCode} button="Activate membership" busy="Checking your code…" fields={[
            { name: "code", label: "Activation code", autoComplete: "off", placeholder: "SALT-XXXXX-XXXXX-XXXXX-XXXXX", hint: "Capitals and dashes don’t matter." }]} />
          <p className="mt-8">No code yet? <Link className="link" href="/membership">See membership</Link></p>
        </>
      )}
    </div>
  );
}
