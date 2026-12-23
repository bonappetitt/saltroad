import type { Metadata } from "next";
import Link from "next/link";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Membership" };

const FAQ = [
  ["How do I cancel?", "Open the link in your Gumroad receipt and choose “Manage membership”. You keep access until the end of the month you have paid for, then it stops by itself."],
  ["Can I use my code twice or share it?", "No. Each code works once and is tied to the account that uses it. After that, you just log in."],
  ["I didn’t get a code.", "Check your spam folder first. The licence key on your Gumroad receipt also works on the activation page."],
  ["What happens if a payment fails?", "Gumroad retries your card. Access continues while it does, and stops if the subscription ends. Update your card on Gumroad to keep going."],
];

export default async function MembershipPage() {
  const viewer = await getViewer();
  const url = process.env.NEXT_PUBLIC_GUMROAD_PRODUCT_URL, price = process.env.NEXT_PUBLIC_MEMBERSHIP_PRICE;
  return (
    <>
      <section className="bg-ink text-white">
        <div className="wrap py-16 lg:py-24">
          <h1 className="max-w-[16ch] text-[clamp(2.5rem,5.5vw,4.25rem)] font-extrabold">Every recipe, for as long as you&rsquo;re cooking.</h1>
          <p className="mt-5 max-w-[52ch] text-lg text-[#e6d9e4]">Full ingredients, methods and notes for the whole collection, on any device. {price ? `${price} a month. ` : "Billed monthly. "}Cancel any time.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {viewer?.isMember ? <Link className="btn-gold" href="/recipes">You&rsquo;re a member. Start cooking</Link>
              : url ? <a className="btn-gold" href={url}>Join on Gumroad</a> : <p className="bg-plum px-4 py-3">Membership opens soon.</p>}
            {!viewer?.isMember && <Link className="btn border border-white bg-transparent" href="/activate">I have a code</Link>}
          </div>
        </div>
      </section>
      <section className="wrap pt-16">
        <h2 className="text-3xl">How it works</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {[["Join on Gumroad", "Gumroad takes the payment. We never see your card details."],
            ["Get your activation code", "It arrives by email. The licence key on your Gumroad receipt works too."],
            ["Activate it once", "Create an account, enter the code, and every recipe opens on that login."]].map(([t, d], i) => (
            <li key={t} className="border-t-4 border-gold pt-4"><h3 className="text-xl">{i + 1}. {t}</h3><p className="mt-2">{d}</p></li>
          ))}
        </ol>
      </section>
      <section className="wrap pt-16">
        <h2 className="text-3xl">Questions</h2>
        <dl className="mt-6 grid gap-x-14 gap-y-8 md:grid-cols-2">{FAQ.map(([q, a]) => <div key={q}><dt className="font-display text-xl font-semibold">{q}</dt><dd className="mt-2 max-w-[55ch]">{a}</dd></div>)}</dl>
      </section>
    </>
  );
}
