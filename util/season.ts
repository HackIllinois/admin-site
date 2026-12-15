/** Month (0-indexed) the HackIllinois planning season starts: September. */
const SEASON_START_MONTH = 8

/**
 * Unix-seconds start of the current HackIllinois season: the most recent
 * September 1 (local time). Events before this belong to past hackathons.
 */
export function currentSeasonStart(now: Date = new Date()): number {
    const year =
        now.getMonth() >= SEASON_START_MONTH
            ? now.getFullYear()
            : now.getFullYear() - 1
    return new Date(year, SEASON_START_MONTH, 1).getTime() / 1000
}

/**
 * Whether an event belongs to the current season (not a past hackathon).
 */
export function isCurrentSeasonEvent(
    event: { startTime: number },
    now: Date = new Date(),
): boolean {
    return event.startTime >= currentSeasonStart(now)
}
