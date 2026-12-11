import { CAMPUSES, multiCampus } from "@/lib/campus";
import { MapPinIcon } from "./icons";

/** Campus switcher. Renders nothing while Look4Event serves a single campus. */
export default function CampusPicker({ current, next }: { current: string; next: string }) {
  if (!multiCampus()) return null;
  return (
    <form action="/campus" className="inline-flex items-center gap-2">
      <input type="hidden" name="next" value={next} />
      <label htmlFor="campus-picker" className="flex items-center gap-1 text-sm text-muted">
        <MapPinIcon className="h-4 w-4" /> Campus
      </label>
      <select id="campus-picker" name="code" defaultValue={current} className="input h-9 w-auto py-0 text-sm">
        {CAMPUSES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.short}
          </option>
        ))}
      </select>
      <button className="btn-ghost h-9 px-3 text-sm">Go</button>
    </form>
  );
}
