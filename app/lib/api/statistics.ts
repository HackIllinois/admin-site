import {
    AdmissionDecision,
    AdmissionService,
    Event,
    EventService,
    EventStatistic,
    StatisticLog,
    RegistrationService,
} from "@/generated"
import { handleError } from "@/util/api-client"
import { isCurrentSeasonEvent } from "@/util/season"

/** Max concurrent `/event/attendees/{id}/` requests while building a snapshot. */
const ATTENDANCE_CONCURRENCY = 10

export interface AttendeeStatsSnapshot {
    latest: StatisticLog | null
    eventLookup: Map<string, Event>
}

/**
 * Runs `fn` over `items` with at most `limit` requests in flight.
 */
async function mapWithConcurrency<T, R>(
    items: T[],
    limit: number,
    fn: (item: T) => Promise<R>,
): Promise<R[]> {
    const results: R[] = []
    for (let i = 0; i < items.length; i += limit) {
        results.push(...(await Promise.all(items.slice(i, i + limit).map(fn))))
    }
    return results
}

/**
 * Counts decisions and RSVPs exactly like Adonix's `statistic-lib.ts#log`.
 */
function summarizeDecisions(
    decisions: AdmissionDecision[],
): Pick<StatisticLog, "decision" | "rsvp"> {
    const count = (pred: (d: AdmissionDecision) => boolean) =>
        decisions.filter(pred).length
    const accepted = (d: AdmissionDecision) => d.status === "ACCEPTED"

    return {
        decision: {
            accepted: count(accepted),
            rejected: count((d) => d.status === "REJECTED"),
            waitlisted: count((d) => d.status === "WAITLISTED"),
            tbd: count((d) => d.status === "TBD"),
        },
        rsvp: {
            accepted: count((d) => accepted(d) && d.response === "ACCEPTED"),
            declined: count((d) => accepted(d) && d.response === "DECLINED"),
            pending: count((d) => accepted(d) && d.response === "PENDING"),
        },
    }
}

/**
 * Fetches current check-in counts for each event. Events with no attendance
 * record yet (404) are skipped, matching the logged snapshots.
 */
async function loadEventStatistics(events: Event[]): Promise<EventStatistic[]> {
    const results = await mapWithConcurrency(
        events,
        ATTENDANCE_CONCURRENCY,
        async ({ eventId }) => {
            const { data } = await EventService.getEventAttendeesById({
                path: { id: eventId },
            })
            return data ? { eventId, attendees: data.attendees.length } : null
        },
    )
    return results.filter((stat): stat is EventStatistic => stat !== null)
}

/**
 * Builds a live statistic snapshot straight from the source collections.
 *
 * The periodic logs behind `GET /statistic/` are only written every 5 minutes,
 * and only while statistic logging is enabled (it is off by default), so they
 * are often stale. Computing the snapshot on demand keeps this page current.
 */
export async function loadLatestAttendeeStats(): Promise<AttendeeStatsSnapshot> {
    const [decisions, events, staffEvents] = await Promise.all([
        AdmissionService.getAdmissionRsvpStaff().then(handleError),
        EventService.getEvent().then(handleError),
        EventService.getEventStaff().then(handleError),
    ])

    // Only track this season's events, not ones from past hackathons.
    const eventLookup = buildEventLookup(
        [...events.events, ...staffEvents.events].filter((event) =>
            isCurrentSeasonEvent(event),
        ),
    )
    const eventStats = await loadEventStatistics([...eventLookup.values()])

    return {
        latest: {
            timestamp: Math.floor(Date.now() / 1000),
            events: eventStats,
            ...summarizeDecisions(decisions),
            shopItems: [],
        },
        eventLookup,
    }
}

/**
 * Builds a lookup from event id to event.
 */
export function buildEventLookup(events: Event[]): Map<string, Event> {
    return new Map(events.map((event) => [event.eventId, event]))
}

/**
 * Formats a Unix-seconds timestamp for display.
 */
export function formatStatisticTimestamp(timestamp: number): string {
    return new Date(timestamp * 1000).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    })
}

/**
 * Formats `part / whole` as a whole-number percentage.
 */
export function formatPercent(part: number, whole: number): string {
    return whole === 0 ? "—" : `${Math.round((part / whole) * 100)}%`
}

/**
 * Returns the number of users who said yes to reimbursement.
 */

export interface ReimbursementStats {
    requested: number
}

export async function loadReimbursementStats(): Promise<ReimbursementStats> {
    const submitted = await RegistrationService.getRegistrationAllByType({
        path: { type: "submitted" },
    }).then(handleError)

    return {
        requested: submitted.filter(
            (s) => s.requestTravelReimbursement === true,
        ).length,
    }
}

/**
 * Returns the number of drafts in total
 */

export interface DraftStats {
    number_of_drafts: number
}

export async function loadDraftStats(): Promise<DraftStats> {
    const drafts = await RegistrationService.getRegistrationAllByType({
        path: { type: "draft" },
    }).then(handleError)

    return {
        number_of_drafts: drafts.length,
    }
}
