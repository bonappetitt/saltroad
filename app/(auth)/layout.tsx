import Image from "next/image";
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid lg:min-h-[680px] lg:grid-cols-2">
      <div className="flex items-center px-5 py-14 sm:px-8"><div className="mx-auto w-full max-w-md">{children}</div></div>
      <div className="relative hidden bg-ink lg:block"><Image src="/recipes/paella.webp" alt="" fill sizes="50vw" className="object-cover" preload /></div>
    </div>
  );
}
