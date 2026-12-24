"use client";
import { useActionState } from "react";
import { connectGumroad, createCodes, recheck, reissueCode, type AdminState } from "@/app/admin/actions";

function Result({ state }: { state: AdminState }) {
  if (state?.error) return <p role="alert" className="text-bad">{state.error}</p>;
  if (!state?.codes) return state?.note ? <p role="status" className="text-good">{state.note}</p> : null;
  return (
    <div role="status" className="border-l-4 border-gold bg-mist p-4">
      <p className="font-semibold">Copy {state.codes.length > 1 ? "these" : "this"} now. Codes are not stored, so they can’t be shown again.</p>
      <pre className="mt-2 text-[15px] whitespace-pre-wrap select-all">{state.codes.join("\n")}</pre>
      {state.codes.length > 0 && state.note && <p className="mt-2 text-[15px]">{state.note}</p>}
    </div>
  );
}
export function CreateCodes() {
  const [state, run, pending] = useActionState(createCodes, null);
  return (
    <form action={run} className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <label><span className="label">How many</span><input className="field w-24" name="count" type="number" min={1} max={50} defaultValue={1} required /></label>
        <label><span className="label">Days of access</span><input className="field w-32" name="days" type="number" min={1} max={3650} defaultValue={30} required /></label>
        <label className="min-w-48 flex-1"><span className="label">Note (only you see this)</span><input className="field" name="note" maxLength={200} placeholder="Newsletter giveaway" /></label>
        <button className="btn" disabled={pending}>{pending ? "Creating…" : "Create codes"}</button>
      </div>
      <Result state={state} />
    </form>
  );
}
export function ConnectGumroad() {
  const [state, run, pending] = useActionState(connectGumroad, null);
  return (
    <form action={run} className="mt-4 space-y-3">
      <button className="btn" disabled={pending}>{pending ? "Connecting…" : "Connect Gumroad"}</button>
      <Result state={state} />
    </form>
  );
}
export function Reissue({ membershipId }: { membershipId: string }) {
  const [state, run, pending] = useActionState(reissueCode.bind(null, membershipId), null);
  return <form action={run}><button className="link" disabled={pending}>Replace code</button><Result state={state} /></form>;
}
export function Recheck({ subscriptionId }: { subscriptionId: string }) {
  const [state, run, pending] = useActionState(recheck.bind(null, subscriptionId), null);
  return <form action={run}><button className="link" disabled={pending}>{pending ? "Checking…" : "Check Gumroad"}</button><Result state={state} /></form>;
}
export function ConfirmButton({ action, ask, children }: { action: () => Promise<void>; ask: string; children: React.ReactNode }) {
  return <form action={action} onSubmit={(e) => { if (!window.confirm(ask)) e.preventDefault(); }}><button className="font-semibold text-bad underline underline-offset-4">{children}</button></form>;
}
