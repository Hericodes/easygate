import { NextResponse } from "next/server";
import { eventCardJson } from "@/lib/app-json";
import { CAMPUSES, campusInfo } from "@/lib/campus";
import { cachedCountUpcoming, cachedTopEvents, cachedUpcomingEvents } from "@/lib/events";

/** The phone app's Home: the week's top events and the next few upcoming ones, as on the website. ?campus= */
export async function GET(req: Request) {
  const campus = campusInfo(new URL(req.url).searchParams.get("campus"));
  const filters = { campus: campus.code };
  const [{ events }, top, total] = await Promise.all([
    cachedUpcomingEvents(filters, { take: 8 }),
    cachedTopEvents(filters),
    cachedCountUpcoming(filters),
  ]);
  return NextResponse.json({
    campus,
    campuses: CAMPUSES,
    top: top.map((e) => ({ ...eventCardJson(e), going: e.going, thisWeek: e.thisWeek })),
    events: events.map(eventCardJson),
    total,
  });
}
