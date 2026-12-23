import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/viewer";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div className="wrap pt-6">
      <nav aria-label="Admin" className="mb-10 flex flex-wrap gap-x-7 gap-y-1 border-b border-line pb-3 font-medium">
        {[["/admin", "Overview"], ["/admin/recipes", "Recipes"], ["/admin/members", "Members"], ["/admin/codes", "Codes"]].map(([h, t]) => <Link key={h} href={h} className="py-1 hover:underline">{t}</Link>)}
      </nav>
      {children}
    </div>
  );
}
