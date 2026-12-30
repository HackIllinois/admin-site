// The admissions table always shows the applicant, then up to
// MAX_TABLE_COLUMNS columns that each person picks for themselves

export type ColumnKey =
    | "school"
    | "reviewers"
    | "human"
    | "aiScore"
    | "finalGrade"
    | "tag"
    | "track"
    | "interest"

// One entry per slot; null leaves the slot empty
export type ColumnSlots = (ColumnKey | null)[]

export const MAX_TABLE_COLUMNS = 6

const ALL_COLUMNS: ColumnKey[] = [
    "school",
    "reviewers",
    "human",
    "aiScore",
    "finalGrade",
    "tag",
    "track",
    "interest",
]

const ADMIN_ONLY: ColumnKey[] = ["aiScore", "finalGrade"]

const LABELS: Record<ColumnKey, string> = {
    school: "School",
    reviewers: "Reviewers",
    human: "Human average",
    aiScore: "AI score",
    finalGrade: "Final grade",
    tag: "Tag",
    track: "Track",
    interest: "Interest",
}

const WIDTHS: Record<ColumnKey, string> = {
    school: "minmax(112px, 1.5fr)",
    reviewers: "minmax(85px, 1fr)",
    human: "95px",
    aiScore: "60px",
    finalGrade: "100px",
    tag: "143px",
    track: "224px",
    interest: "150px",
}

const APPLICANT_WIDTH = "minmax(180px, 2fr)"
const CHECKBOX_WIDTH = "20px"

export function availableColumns(isAdmin: boolean): ColumnKey[] {
    return ALL_COLUMNS.filter((key) => isAdmin || !ADMIN_ONLY.includes(key))
}

export function defaultColumns(isAdmin: boolean): ColumnSlots {
    return isAdmin
        ? ["reviewers", "human", "finalGrade", "tag", "track", "interest"]
        : ["school", "reviewers", "human", "tag", "track", "interest"]
}

// Staff see their own score in the human column
export function columnLabel(key: ColumnKey, isAdmin: boolean): string {
    if (key === "human" && !isAdmin) return "Your score"
    return LABELS[key]
}

export function shownColumns(slots: ColumnSlots): ColumnKey[] {
    return slots.filter((key): key is ColumnKey => key !== null)
}

// Puts a column in one slot. A column already shown in another slot swaps
// places with whatever this slot showed, so no column appears twice.
export function setColumn(
    slots: ColumnSlots,
    index: number,
    key: ColumnKey | null,
): ColumnSlots {
    const next = [...slots]
    const from = key === null ? -1 : next.indexOf(key)
    if (from !== -1 && from !== index) next[from] = next[index]
    next[index] = key
    return next
}

// Reads a saved choice (JSON from localStorage). Anything malformed, repeated
// or not available to this person falls back to the defaults.
export function readSavedColumns(
    saved: string | null,
    isAdmin: boolean,
): ColumnSlots {
    if (!saved) return defaultColumns(isAdmin)
    let parsed: unknown
    try {
        parsed = JSON.parse(saved)
    } catch {
        return defaultColumns(isAdmin)
    }
    if (!Array.isArray(parsed) || parsed.length !== MAX_TABLE_COLUMNS)
        return defaultColumns(isAdmin)
    const available = availableColumns(isAdmin)
    const keys = parsed.filter((key) => key !== null)
    const valid =
        keys.every((key) => available.includes(key)) &&
        new Set(keys).size === keys.length
    return valid ? (parsed as ColumnSlots) : defaultColumns(isAdmin)
}

// CSS grid columns for a row: the optional checkbox, the applicant, then each
// shown column
export function gridTemplate(
    columns: ColumnKey[],
    selectable: boolean,
): string {
    return [
        ...(selectable ? [CHECKBOX_WIDTH] : []),
        APPLICANT_WIDTH,
        ...columns.map((key) => WIDTHS[key]),
    ].join(" ")
}
