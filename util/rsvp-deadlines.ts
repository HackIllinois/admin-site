import dayjs from "dayjs"
import timezone from "dayjs/plugin/timezone"
import utc from "dayjs/plugin/utc"

dayjs.extend(utc)
dayjs.extend(timezone)

const CENTRAL = "America/Chicago"

/** A deadline of 11:59 PM includes that whole minute. */
export function centralToIso(input: string): string | null {
    return input ? dayjs.tz(`${input}:59`, CENTRAL).toISOString() : null
}

/** The value of a datetime-local input. */
export function isoToCentral(deadline: string | null): string {
    return deadline
        ? dayjs(deadline).tz(CENTRAL).format("YYYY-MM-DDTHH:mm")
        : ""
}
