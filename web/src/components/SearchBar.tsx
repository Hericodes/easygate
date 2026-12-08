import { SearchIcon } from "./icons";

/** Search box that opens the Explore page with the results. */
export default function SearchBar({
  q,
  category,
  className = "",
}: {
  q?: string;
  category?: string;
  className?: string;
}) {
  return (
    <form
      action="/events"
      role="search"
      className={`flex items-center gap-2 rounded-xl border border-[#d9cdbb] bg-paper p-1.5 pl-3.5 transition-colors focus-within:border-ink sm:pl-4 ${className}`}
    >
      <SearchIcon className="h-5 w-5 shrink-0 text-muted" strokeWidth={2} />
      <input
        name="q"
        defaultValue={q}
        aria-label="Search events"
        placeholder="Search parties, concerts, venues…"
        className="min-w-0 flex-1 bg-transparent py-2 text-base text-ink outline-none placeholder:text-muted sm:text-[15px]"
      />
      {category && <input type="hidden" name="category" value={category} />}
      <button className="btn-primary h-10 rounded-lg px-4 sm:px-6">Search</button>
    </form>
  );
}
