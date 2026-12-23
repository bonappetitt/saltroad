"use client";
import { useActionState } from "react";
import type { FormState } from "@/app/actions";

type Field = { name: string; label: string; type?: string; autoComplete?: string; hint?: string; placeholder?: string };

/** Every simple form on the site: fields, one button, one clear error. */
export function SimpleForm({ action, fields, button, busy, next }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; fields: Field[]; button: string; busy: string; next?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  if (state?.done) return <p role="status" className="bg-mist p-5 text-lg">{state.done}</p>;
  return (
    <form action={run} className="space-y-5">
      {next && <input type="hidden" name="next" value={next} />}
      {state?.error && <p role="alert" className="border-l-4 border-bad bg-[#fbeeed] px-4 py-3 text-bad">{state.error}</p>}
      {fields.map((f) => (
        <div key={f.name}>
          <label className="label" htmlFor={f.name}>{f.label}</label>
          <input id={f.name} name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} placeholder={f.placeholder} required className="field"
            defaultValue={f.name === "email" ? state?.email : f.name === "name" ? state?.name : undefined} aria-describedby={f.hint ? `${f.name}-hint` : undefined} spellCheck={false} />
          {f.hint && <p id={`${f.name}-hint`} className="mt-1.5 text-[15px] text-ink-soft">{f.hint}</p>}
        </div>
      ))}
      <button className="btn w-full" disabled={pending}>{pending ? busy : button}</button>
    </form>
  );
}
