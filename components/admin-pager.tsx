import Link from "next/link";
export const ADMIN_PAGE = 50;
export const range = (page: number): [number, number] => [(page - 1) * ADMIN_PAGE, page * ADMIN_PAGE - 1];
export const pageOf = (p?: string) => Math.max(1, Math.floor(Number(p)) || 1);
export function Pager({ page, total, base, params }: { page: number; total: number; base: string; params: Record<string, string | undefined> }) {
  const pages = Math.ceil(total / ADMIN_PAGE);
  if (pages <= 1) return null;
  const href = (n: number) => `${base}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)) as Record<string, string>, page: String(n) })}`;
  return <nav aria-label="Pages" className="mt-6 flex items-center gap-6">{page > 1 && <Link className="link" href={href(page - 1)}>Previous</Link>}<span className="tabular-nums">Page {page} of {pages}</span>{page < pages && <Link className="link" href={href(page + 1)}>Next</Link>}</nav>;
}
