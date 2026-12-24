// Review scoring: technical + passion (1-5 each) + booster points, as adonix
// computes it. Types come from the generated client.
import type {
    ApplicationReview,
    ApplicationReviewRequest,
    ReviewBoosters as ApiReviewBoosters,
} from "@/generated"

// Boosters as the API returns them, with the computed hackathon booster
export type ReviewBoosters = NonNullable<ApiReviewBoosters>

// Checkmarks a reviewer ticks; the hackathon booster and the automatic
// referral booster are computed
export type BoosterChecks = Omit<
    ReviewBoosters,
    "fourPlusHackathons" | "hackathons" | "autoReferral"
>

// Scoring fields of one review. All null for pending reviews; legacy reviews
// from before boosters have only `score`.
export type ReviewRubric = Pick<
    ApplicationReview,
    "score" | "technical" | "passion" | "boosters" | "total"
>

// Body for PUT /admission/review/{id}/
export type RubricReviewRequest = ApplicationReviewRequest

export const MIN_HACKATHONS_FOR_BOOSTER = 4

export const BOOSTER_POINTS = {
    projects: 1,
    hackathons: 1,
    bigCompany: 1,
    influencer: 2,
    referral: 1,
} as const

export const NO_BOOSTERS: BoosterChecks = {
    projects: false,
    bigCompany: false,
    influencer: false,
    hackathonWinner: false,
    referral: false,
}

export const BOOSTER_OPTIONS: {
    key: keyof BoosterChecks
    label: string
    points: number
}[] = [
    { key: "projects", label: "Cool or complex projects", points: 1 },
    { key: "bigCompany", label: "Worked at a big-name company", points: 1 },
    {
        key: "influencer",
        label: "Tech influencer / active on social",
        points: 2,
    },
    { key: "hackathonWinner", label: "Won a previous hackathon", points: 1 },
    { key: "referral", label: "Referred by someone we know", points: 1 },
]

export const RUBRIC_MIN_TOTAL = 2
export const RUBRIC_MAX_TOTAL =
    5 +
    5 +
    BOOSTER_POINTS.projects +
    BOOSTER_POINTS.hackathons +
    BOOSTER_POINTS.bigCompany +
    BOOSTER_POINTS.influencer +
    BOOSTER_POINTS.referral

export function isValidRubricScore(n: unknown): n is number {
    return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 5
}

// Same rule as the backend: the leading number of the answer ("2-3" is 2,
// "4+" is 4, "None" is 0)
export function hasFourPlusHackathons(
    hackathonsParticipated: string | undefined,
): boolean {
    const count = /^\s*(\d+)/.exec(hackathonsParticipated ?? "")?.[1]
    return count !== undefined && Number(count) >= MIN_HACKATHONS_FOR_BOOSTER
}

// How a booster checkmark shows. When the referral booster is on
// automatically, its checkmark shows as on and the reviewer cannot change it.
// The stored value stays the reviewer's own choice: if the referral is
// removed later (or its link is turned off), the booster goes off again.
export function boosterCheckState(
    key: keyof BoosterChecks,
    checks: BoosterChecks,
    autoReferral: boolean,
): { checked: boolean; locked: boolean } {
    const locked = key === "referral" && autoReferral
    return { checked: checks[key] || locked, locked }
}

// The winner checkmark still records a win, but it adds no point once the
// applicant already has the automatic 4+ hackathon booster.
export function boosterPointsLabel(
    key: keyof BoosterChecks,
    points: number,
    fourPlusHackathons: boolean,
): string {
    if (key === "hackathonWinner" && fourPlusHackathons)
        return "already counted"
    return `+${points}`
}

// Technical + passion + booster points. The hackathon booster counts once,
// whether from 4+ hackathons or a hackathon win. The referral booster counts
// once, whether automatic (an email referral or a referral link that gives
// it) or from the reviewer's checkmark.
export function rubricTotal(
    technical: number,
    passion: number,
    checks: BoosterChecks,
    fourPlusHackathons: boolean,
    autoReferral = false,
): number {
    const hackathons = fourPlusHackathons || checks.hackathonWinner
    return (
        technical +
        passion +
        (checks.projects ? BOOSTER_POINTS.projects : 0) +
        (hackathons ? BOOSTER_POINTS.hackathons : 0) +
        (checks.bigCompany ? BOOSTER_POINTS.bigCompany : 0) +
        (checks.influencer ? BOOSTER_POINTS.influencer : 0) +
        (checks.referral || autoReferral ? BOOSTER_POINTS.referral : 0)
    )
}

type MaybeRubric = Partial<ReviewRubric> & { score?: number | null }

// Reads a review from either API version. Older responses have only `score`.
export function readRubric(review: MaybeRubric | undefined): ReviewRubric {
    const score = isValidRubricScore(review?.score) ? review.score : null
    if (
        !isValidRubricScore(review?.technical) ||
        !isValidRubricScore(review?.passion)
    ) {
        return {
            score,
            technical: null,
            passion: null,
            boosters: null,
            total: null,
        }
    }
    const b = review.boosters
    const boosters: ReviewBoosters = {
        projects: b?.projects ?? false,
        bigCompany: b?.bigCompany ?? false,
        influencer: b?.influencer ?? false,
        hackathonWinner: b?.hackathonWinner ?? false,
        // Rubric reviews saved before PR #421 have no referral
        referral: b?.referral ?? false,
        // Responses from before the referral system have no autoReferral
        autoReferral: b?.autoReferral ?? false,
        fourPlusHackathons: b?.fourPlusHackathons ?? false,
        hackathons: b?.hackathons ?? false,
    }
    return {
        score,
        technical: review.technical,
        passion: review.passion,
        boosters,
        total:
            typeof review.total === "number"
                ? review.total
                : rubricTotal(
                      review.technical,
                      review.passion,
                      boosters,
                      boosters.fourPlusHackathons,
                      boosters.autoReferral,
                  ),
    }
}

// A review with a rubric or a legacy score; pending reviews are false
export function isScoredReview(review: MaybeRubric | undefined): boolean {
    const rubric = readRubric(review)
    return rubric.total !== null || rubric.score !== null
}

export function reviewStatus(review: MaybeRubric | undefined): string {
    const rubric = readRubric(review)
    if (rubric.total !== null) return `scored ${rubric.total}`
    if (rubric.score !== null) return `scored ${rubric.score}/5 (old scale)`
    return "not yet"
}

export function formatHumanTotal(total: number | null | undefined): string {
    if (typeof total !== "number") return "—"
    return Number.isInteger(total) ? String(total) : total.toFixed(1)
}
