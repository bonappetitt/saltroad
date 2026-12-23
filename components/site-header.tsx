import Link from "next/link";
import { getViewer } from "@/lib/viewer";

export async function SiteHeader() {
  const viewer = await getViewer();
  return (
    <header className="border-b border-line bg-white">
      <div className="wrap flex flex-wrap items-center justify-between gap-x-6 py-3">
        <Link href="/" className="font-display text-2xl font-extrabold tracking-tight">Saltroad</Link>
        <nav aria-label="Main" className="order-last flex basis-full justify-between pt-1 text-[15px] font-medium sm:order-none sm:justify-start sm:gap-5 sm:text-[17px] sm:basis-auto sm:pt-0">
          <Link className="py-1.5 hover:underline" href="/recipes">Recipes</Link>
          <Link className="py-1.5 hover:underline" href="/#cuisines">Cuisines</Link>
          <Link className="py-1.5 hover:underline" href="/#collections">Collections</Link>
          {!viewer?.isMember && <Link className="py-1.5 hover:underline" href="/membership">Membership</Link>}
        </nav>
        <div className="flex items-center gap-2 sm:ml-auto">
          {viewer?.isAdmin && <Link className="px-2 font-medium hover:underline" href="/admin">Admin</Link>}
          {viewer
            ? <Link className="btn-line btn-sm" href="/account">My account</Link>
            : <><Link className="px-2 font-medium hover:underline" href="/login">Log in</Link><Link className="btn btn-sm" href="/register">Sign up</Link></>}
        </div>
      </div>
    </header>
  );
}
