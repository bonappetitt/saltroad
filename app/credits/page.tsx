import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Photo credits" };

export default async function Credits() {
  const db = await supabaseServer();
  const { data } = await db.from("recipes").select("slug,title,photo_credit,photo_credit_url,photo_license").neq("photo_credit", "").order("title");
  return (
    <div className="wrap max-w-3xl pt-12">
      <h1 className="text-4xl">Photo credits</h1>
      <p className="mt-4">Photos marked CC BY 2.0 are used under the <a className="link" href="https://creativecommons.org/licenses/by/2.0/">Creative Commons Attribution 2.0 licence</a>. They have been resized and cropped. The photographers do not endorse this site.</p>
      <ul className="mt-8">
        {data?.map((r) => <li key={r.slug} className="flex flex-wrap justify-between gap-x-6 border-b border-line py-2"><span>{r.title}</span><span><a className="underline" href={r.photo_credit_url} rel="noopener nofollow">{r.photo_credit}</a>{r.photo_license && `, ${r.photo_license}`}</span></li>)}
      </ul>
    </div>
  );
}
