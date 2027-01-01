import type {
    AdmissionDecision,
    Applicant,
    ApplicantTag,
    RegistrationApplicationDraft,
} from "@/generated"
import { APPLICANT_TAGS } from "./applicant-tags"
import { isScoredReview } from "./review-rubric"
import {
    matchesReferralSource,
    readReferral,
    type ReferralSourceFilter,
} from "./referral"
import {
    APPLICANT_TRACKS,
    applicantTrack,
    type ApplicantTrack,
} from "./applicant-tracks"
import {
    INTEREST_FILTERS,
    applicantInterest,
    matchesInterest,
    type ApplicantInterest,
    type InterestFilter,
} from "./applicant-interest"

export type TagFilter = "all" | ApplicantTag
export type TrackFilter = "all" | "unknown" | ApplicantTrack
export type ReviewerFilter = string // "all", "none", or a reviewer id
export type BoosterFilter =
    | "projects"
    | "bigCompany"
    | "influencer"
    | "hackathons"
    | "referral"

export type ApplicantListRow = Applicant & {
    // null when the applicant's registration could not be loaded
    track?: ApplicantTrack | null
    // null when the applicant's registration could not be loaded
    interest?: ApplicantInterest | null
}

export const BOOSTER_FILTERS: {
    value: BoosterFilter
    label: string
}[] = [
    { value: "projects", label: "Projects" },
    { value: "bigCompany", label: "Big company" },
    { value: "influencer", label: "Influencer" },
    { value: "hackathons", label: "Hackathon" },
    { value: "referral", label: "Referral" },
]

// Single choices also work for existing callers. An empty list means all.
type Choices<T> = T | T[]

function choices<T>(values: Choices<T> | null | undefined): T[] {
    if (values == null) return []
    return Array.isArray(values) ? values : [values]
}

export type ListFilters = {
    query: string
    reviewer: Choices<ReviewerFilter>
    tag: Choices<TagFilter>
    school?: Choices<string> | null
    boosters?: BoosterFilter[]
    referralSource?: Choices<ReferralSourceFilter>
    track?: Choices<TrackFilter>
    interest?: Choices<InterestFilter>
}

export type ListStats = {
    total: number
    aiGraded: number
    checked: number
}

export type TagCounts = Record<TagFilter, number>

// The API includes decisionLock while mail is in flight and after it was sent.
export function canAssignApplicant(row: ApplicantListRow) {
    return !("decisionLock" in row && row.decisionLock)
}

export function computeStats(rows: ApplicantListRow[]): ListStats {
    return {
        total: rows.length,
        aiGraded: rows.filter((r) => r.aiGraded ?? r.aiScore != null).length,
        // Rubric reviews have no single score, so check either kind
        checked: rows.filter((r) => r.reviewers.some((v) => isScoredReview(v)))
            .length,
    }
}

export function matchesReviewer(
    row: Applicant,
    reviewer: Choices<ReviewerFilter>,
): boolean {
    const selected = choices(reviewer)
    return (
        selected.length === 0 ||
        selected.includes("all") ||
        (selected.includes("none") && row.reviewers.length === 0) ||
        row.reviewers.some((v) => selected.includes(v.reviewerId))
    )
}

function matchesBooster(
    row: ApplicantListRow,
    boosters: BoosterFilter[],
): boolean {
    if (boosters.length === 0) return true
    // The automatic referral booster needs no review to be on
    if (boosters.includes("referral") && readReferral(row.referral).booster)
        return true
    return row.reviewers.some((review) =>
        boosters.some((booster) => review.boosters?.[booster] === true),
    )
}

// Adds each applicant's track and software/hardware interest from their
// registration and admission decision. Without decisions (null) the track is
// unknown, but interest only needs the registration.
export function withApplicationDetails<T extends ApplicantListRow>(
    rows: T[],
    registrations: RegistrationApplicationDraft[],
    decisions: AdmissionDecision[] | null,
): (T & {
    track: ApplicantTrack | null
    interest: ApplicantInterest | null
})[] {
    const registrationById = new Map(registrations.map((r) => [r.userId, r]))
    const decisionById = decisions
        ? new Map(decisions.map((d) => [d.userId, d]))
        : null
    return rows.map((row) => ({
        ...row,
        track: decisionById
            ? applicantTrack(
                  registrationById.get(row.userId),
                  decisionById.get(row.userId),
              )
            : null,
        interest: applicantInterest(registrationById.get(row.userId)),
    }))
}

export type InterestCounts = Record<InterestFilter, number>

// Counts per software/hardware interest for the rows that pass the reviewer
// filter. Software and Hardware both include applicants who chose both.
export function interestCounts(
    rows: ApplicantListRow[],
    reviewer: Choices<ReviewerFilter>,
): InterestCounts {
    const byReviewer = rows.filter((r) => matchesReviewer(r, reviewer))
    const counts = {} as InterestCounts
    for (const { value } of INTEREST_FILTERS) {
        counts[value] = byReviewer.filter((r) =>
            matchesInterest(r.interest, value),
        ).length
    }
    return counts
}

function matchesTrack(row: ApplicantListRow, track: TrackFilter): boolean {
    if (track === "all") return true
    if (track === "unknown") return !row.track
    return row.track === track
}

export type TrackCounts = Record<TrackFilter, number>

// Counts per track for the rows that pass the reviewer filter
export function trackCounts(
    rows: ApplicantListRow[],
    reviewer: Choices<ReviewerFilter>,
): TrackCounts {
    const byReviewer = rows.filter((r) => matchesReviewer(r, reviewer))
    const counts = {
        all: byReviewer.length,
        unknown: byReviewer.filter((r) => !r.track).length,
    } as TrackCounts
    for (const track of APPLICANT_TRACKS) {
        counts[track] = byReviewer.filter((r) => r.track === track).length
    }
    return counts
}

function normalizeQuery(query: string): string {
    return query.trim().replace(/\s+/g, " ").toLowerCase()
}

// Lower is better: 0 = a field starts with the query, 1 = a word in a field
// starts with it, 2 = it appears anywhere. null = no match.
function queryRank(row: Applicant, q: string): number | null {
    let best: number | null = null
    // Fields can arrive null from the API despite the generated types
    for (const raw of [row.name, row.email, row.school]) {
        const field = (raw ?? "").toLowerCase()
        const index = field.indexOf(q)
        if (index === -1) continue
        let rank = 2
        if (field.startsWith(q)) rank = 0
        else if (field.split(/[\s@._-]+/).some((w) => w.startsWith(q))) rank = 1
        if (best === null || rank < best) best = rank
        if (best === 0) break
    }
    return best
}

export function filterApplicants<T extends ApplicantListRow>(
    rows: T[],
    filters: ListFilters,
    gradeSort: "ascending" | "descending" | "none" = "none",
): T[] {
    const q = normalizeQuery(filters.query)
    const tags = choices(filters.tag)
    const schools = new Set(
        choices(filters.school)
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean),
    )
    const sources = choices(filters.referralSource)
    const tracks = choices(filters.track)
    const interests = choices(filters.interest)
    const ranked: { row: T; rank: number; index: number }[] = []
    rows.forEach((r, index) => {
        if (!matchesReviewer(r, filters.reviewer)) return
        if (tags.length && !tags.includes("all") && !tags.includes(r.tag))
            return
        if (schools.size && !schools.has((r.school ?? "").trim().toLowerCase()))
            return
        if (!matchesBooster(r, filters.boosters ?? [])) return
        if (
            sources.length &&
            !sources.some((source) => matchesReferralSource(r.referral, source))
        )
            return
        if (tracks.length && !tracks.some((track) => matchesTrack(r, track)))
            return
        if (
            interests.length &&
            !interests.some((interest) => matchesInterest(r.interest, interest))
        )
            return
        const rank = q ? queryRank(r, q) : 0
        if (rank === null) return
        ranked.push({ row: r, rank, index })
    })
    ranked.sort((a, b) => {
        if (gradeSort !== "none") {
            const left = a.row.finalGrade
            const right = b.row.finalGrade
            if (left == null && right != null) return 1
            if (right == null && left != null) return -1
            if (left != null && right != null && left !== right)
                return gradeSort === "ascending" ? left - right : right - left
        }
        return a.rank - b.rank || a.index - b.index
    })
    return ranked.map((x) => x.row)
}

const PAGE_SIZE = 50

// Page numbers and the first displayed row start at one. Assigning a reviewer
// can remove rows from the current filter, including the entire last page.
export function applicantPage<T>(matches: readonly T[], requested: number) {
    const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE))
    const page = Math.min(totalPages, Math.max(1, requested))
    const start = (page - 1) * PAGE_SIZE
    return {
        rows: matches.slice(start, start + PAGE_SIZE),
        page,
        totalPages,
        first: matches.length ? start + 1 : 0,
    }
}

export function schoolOptions(
    rows: Applicant[],
): { value: string; label: string }[] {
    const schools = new Map<string, string>()
    for (const row of rows) {
        const school = (row.school ?? "").trim()
        if (school) {
            const key = school.toLowerCase()
            if (!schools.has(key)) schools.set(key, school)
        }
    }
    return [
        { value: "", label: "All schools" },
        ...[...schools.values()]
            .sort((a, b) => a.localeCompare(b))
            .map((school) => ({ value: school, label: school })),
    ]
}

export type HighlightPart = { text: string; match: boolean }

// Splits text into matching and non-matching parts for the search query
export function highlightParts(
    text: string | null | undefined,
    query: string,
): HighlightPart[] {
    const value = text ?? ""
    const q = normalizeQuery(query)
    if (!q || !value) return value ? [{ text: value, match: false }] : []
    const lower = value.toLowerCase()
    const parts: HighlightPart[] = []
    let start = 0
    let index = lower.indexOf(q)
    while (index !== -1) {
        if (index > start)
            parts.push({ text: value.slice(start, index), match: false })
        parts.push({ text: value.slice(index, index + q.length), match: true })
        start = index + q.length
        index = lower.indexOf(q, start)
    }
    if (start < value.length)
        parts.push({ text: value.slice(start), match: false })
    return parts
}

// Counts per tag for the rows that pass the reviewer filter
export function tagCounts(
    rows: Applicant[],
    reviewer: Choices<ReviewerFilter>,
): TagCounts {
    const byReviewer = rows.filter((r) => matchesReviewer(r, reviewer))
    const counts = { all: byReviewer.length } as TagCounts
    for (const tag of APPLICANT_TAGS) {
        counts[tag] = byReviewer.filter((r) => r.tag === tag).length
    }
    return counts
}

export function reviewerOptions(
    rows: Applicant[],
): { value: string; label: string }[] {
    const labels = new Map<string, string>()
    for (const r of rows)
        for (const v of r.reviewers)
            if (!labels.has(v.reviewerId) || v.name)
                labels.set(v.reviewerId, v.name ?? v.reviewerId)
    return [
        { value: "all", label: "All reviewers" },
        { value: "none", label: "Unassigned" },
        ...[...labels.keys()]
            .sort()
            .map((id) => ({ value: id, label: labels.get(id)! })),
    ]
}

export function reviewerNames(row: Applicant): string {
    return row.reviewers.map((v) => v.name ?? v.reviewerId).join(", ")
}

// While reviewing, an admin sees the AI score only after saving their own score.
// Once grades are finalized (locked), every admin sees it.
export function aiScoreText(
    row: Applicant,
    adminId: string | undefined,
): string {
    if (!adminId || row.aiScore == null) return ""
    if (row.locked) return String(row.aiScore)
    const ownReview = row.reviewers.find((r) => r.reviewerId === adminId)
    return isScoredReview(ownReview) ? String(row.aiScore) : ""
}

// True when the signed-in reviewer has scored this application, on either
// scale. Another reviewer's score does not count.
export function gradedBy(
    reviewers: Applicant["reviewers"] | undefined,
    myId: string | null,
): boolean {
    if (!myId) return false
    return (reviewers ?? []).some(
        (v) => v.reviewerId === myId && isScoredReview(v),
    )
}
