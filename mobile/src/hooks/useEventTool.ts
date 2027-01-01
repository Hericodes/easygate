import { organizerApi } from "../lib/organizer-api";
import type { EventOverview } from "../lib/organizer-types";
import { useApi } from "./useApi";

/** The events this organizer has opened, so their tools don't each load the event again. */
const opened = new Map<string, EventOverview>();
export const forgetOpenedEvents = () => opened.clear();

/** An event's own page: always the latest. */
export const loadManagedEvent = async (id: string) => {
  const overview = await organizerApi.event(id);
  opened.set(id, overview);
  return overview;
};

/** One of an event's tools: what the tool shows, and the event it belongs to. */
export function useEventTool<T>(id: string, load: (id: string) => Promise<T>) {
  return useApi(async () => {
    const [overview, data] = await Promise.all([opened.get(id) ?? loadManagedEvent(id), load(id)]);
    return { overview, data };
  }, [id]);
}
