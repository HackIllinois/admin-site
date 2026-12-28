import type {
    AiGradeRequest,
    AiGradeResponse,
    Applicant,
    FinalizeGradesResponse,
} from "@/generated"
import { chunk } from "./bulk-assign"

// Applications per AI grading request. Each one is a separate model call, so
// small batches keep every request well under a timeout.
export const AI_GRADE_BATCH = 10
// The endpoint takes at most this many user ids
export const MAX_AI_GRADE_USER_IDS = 500
// Never loop forever, even if the server keeps reporting work
export const MAX_AI_GRADE_ROUNDS = 200

// Match the server: legacy scores and emailed applications cannot be finalized.
export function isGradedRow(
    row: Pick<Applicant, "reviewers" | "decisionLock">,
): boolean {
    return (
        !row.decisionLock &&
        row.reviewers.some(
            (review) => review.technical != null && review.passion != null,
        )
    )
}

// Graded rows the AI still has to score before grades can be finalized
export function rowsNeedingAiGrade(
    rows: Pick<
        Applicant,
        "userId" | "reviewers" | "aiScore" | "aiGraded" | "decisionLock"
    >[],
): string[] {
    return rows
        .filter(
            (row) => isGradedRow(row) && !(row.aiGraded ?? row.aiScore != null),
        )
        .map((row) => row.userId)
}

export type AiGradingProgress = { graded: number; failed: number }

// Grades the given applications in batches of AI_GRADE_BATCH, until the server
// has nothing left to grade among them. Failed applications are retried by the
// server up to its attempt limit, so `failed` can count one more than once.
export async function runAiGrading(
    userIds: readonly string[],
    send: (request: AiGradeRequest) => Promise<AiGradeResponse>,
    onProgress: (progress: AiGradingProgress) => void = () => {},
): Promise<AiGradingProgress> {
    const progress: AiGradingProgress = { graded: 0, failed: 0 }
    for (const ids of chunk([...new Set(userIds)], MAX_AI_GRADE_USER_IDS)) {
        for (let round = 1; ; round++) {
            if (round > MAX_AI_GRADE_ROUNDS)
                throw new Error(
                    "AI grading did not finish. Retry before finalizing.",
                )
            const response = await send({
                userIds: ids,
                limit: AI_GRADE_BATCH,
                dryRun: false,
            })
            progress.graded += response.graded
            progress.failed += response.failed
            onProgress({ ...progress })
            if (response.graded + response.failed === 0) break
        }
    }
    return progress
}

function count(n: number): string {
    return `${n} ${n === 1 ? "application" : "applications"}`
}

// One line for the admin after finalizing
export function finalizeSummary(
    result: FinalizeGradesResponse,
    ai: AiGradingProgress,
): { kind: "ok" | "error"; text: string } {
    const parts = [`Finalized and locked ${count(result.finalized.length)}.`]
    if (ai.graded) parts.push(`The AI graded ${count(ai.graded)} first.`)
    if (result.missingAiScore.length)
        parts.push(
            `${count(result.missingAiScore.length)} still ${result.missingAiScore.length === 1 ? "has" : "have"} no AI score, so ${result.missingAiScore.length === 1 ? "it was" : "they were"} skipped and ${result.missingAiScore.length === 1 ? "stays" : "stay"} unlocked.`,
        )
    return {
        kind: result.missingAiScore.length ? "error" : "ok",
        text: parts.join(" "),
    }
}

// The final grade with 2 decimals, or a dash before grades are finalized
export function finalGradeText(grade: number | null): string {
    return grade == null ? "—" : grade.toFixed(2)
}
