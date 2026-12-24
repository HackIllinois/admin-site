import type { Applicant } from "@/generated"
import { isValidRubricScore } from "../review-rubric"

type Rating = Pick<
    Applicant["reviewers"][number],
    "reviewerId" | "technical" | "passion"
>

function ratingSum({ technical, passion }: Rating) {
    return isValidRubricScore(technical) && isValidRubricScore(passion)
        ? technical + passion
        : null
}

// Compare this application with each reviewer's full set of completed
// reviews for this event. Boosters and legacy single scores aren't ratings.
export function reviewerZScores(
    applicants: readonly { reviewers: readonly Rating[] }[],
    current: readonly Rating[],
) {
    const scores = new Map<string, number>()
    const history = new Map(current.map((r) => [r.reviewerId, [] as number[]]))
    for (const { reviewers } of applicants) {
        for (const review of reviewers) {
            const sum = ratingSum(review)
            if (sum !== null) history.get(review.reviewerId)?.push(sum)
        }
    }

    for (const review of current) {
        const sum = ratingSum(review)
        const values = history.get(review.reviewerId)
        if (sum === null || !values || values.length < 10) continue
        const mean = values.reduce((total, n) => total + n, 0) / values.length
        const variance =
            values.reduce((total, n) => total + (n - mean) ** 2, 0) /
            values.length
        if (variance > 0)
            scores.set(review.reviewerId, (sum - mean) / Math.sqrt(variance))
    }
    return scores
}
