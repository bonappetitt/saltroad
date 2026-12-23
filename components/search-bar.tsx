import Form from "next/form";

export function SearchBar({ q = "", big = false }: { q?: string; big?: boolean }) {
  return (
    <Form action="/recipes" role="search" className="flex w-full overflow-hidden rounded-sm bg-white text-ink ring-1 ring-ink focus-within:ring-3 focus-within:ring-gold">
      <label className="sr-only" htmlFor="q">Search recipes</label>
      <input id="q" name="q" type="search" defaultValue={q} maxLength={120} enterKeyHint="search"
        placeholder="Chickpeas, Thai, 30 min"
        className={`min-w-0 flex-1 px-4 outline-none placeholder:text-[#76606f] ${big ? "py-4 text-lg" : "py-3"}`} />
      <button className="bg-gold px-5 font-semibold hover:bg-[#ffc03a] sm:px-7">Search</button>
    </Form>
  );
}
