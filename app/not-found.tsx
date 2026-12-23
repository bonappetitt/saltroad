import Link from "next/link";
export default function NotFound() {
  return <div className="wrap pt-20"><h1 className="text-4xl">We couldn&rsquo;t find that page</h1><p className="mt-3">It may have moved, or the link may be mistyped.</p><Link className="btn mt-6" href="/recipes">Browse recipes</Link></div>;
}
