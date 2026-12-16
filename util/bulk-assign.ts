import type {
    ApplicantsReviewerAssignRequest,
    ApplicantsReviewerAssignResponse,
} from "@/generated"
import type { ApplicantListRow } from "./admissions-list"

// The endpoint takes at most this many user ids per request
export const MAX_BULK_ASSIGNMENTS = 500

// An admin may not be in the staff list. Offer them once, ahead of other reviewers.
export function bulkReviewerOptions(
    staff: readonly { userId: string; name: string }[],
    myId: string,
) {
    return [
        { userId: myId, name: "You" },
        ...staff
            .filter((reviewer) => reviewer.userId !== myId)
            .sort((a, b) => a.name.localeCompare(b.name)),
    ]
}

// The header checkbox changes only this page, keeping other pages intact.
export function setPageSelection(
    selected: ReadonlySet<string>,
    pageIds: readonly string[],
    checked: boolean,
): Set<string> {
    const next = new Set(selected)
    for (const id of pageIds) {
        if (checked) next.add(id)
        else next.delete(id)
    }
    return next
}

export type BulkAssignResult = ApplicantsReviewerAssignResponse & {
    // Ids in a request that failed, to retry
    failed: string[]
    // Why the first failed request failed
    error: string | null
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
    const chunks: T[][] = []
    for (let i = 0; i < items.length; i += size)
        chunks.push(items.slice(i, i + size))
    return chunks
}

// Assigns the reviewer in requests of up to MAX_BULK_ASSIGNMENTS ids, one
// after another. A failed request marks its ids failed; the rest still run.
export async function bulkAssign(
    userIds: readonly string[],
    reviewerId: string,
    send: (
        request: ApplicantsReviewerAssignRequest,
    ) => Promise<ApplicantsReviewerAssignResponse>,
    errorText: (error: unknown) => string,
): Promise<BulkAssignResult> {
    const result: BulkAssignResult = {
        assigned: [],
        alreadyAssigned: [],
        notFound: [],
        failed: [],
        error: null,
    }
    const unique = [...new Set(userIds)]
    for (const ids of chunk(unique, MAX_BULK_ASSIGNMENTS)) {
        try {
            const response = await send({ reviewerId, userIds: ids })
            result.assigned.push(...response.assigned)
            result.alreadyAssigned.push(...response.alreadyAssigned)
            result.notFound.push(...response.notFound)
        } catch (error) {
            result.failed.push(...ids)
            result.error ??= errorText(error)
        }
    }
    return result
}

function count(n: number): string {
    return `${n} ${n === 1 ? "application" : "applications"}`
}

// One line for the admin after a bulk assignment
export function bulkAssignSummary(
    result: BulkAssignResult,
    reviewerName: string,
): { kind: "ok" | "error"; text: string } {
    const parts = [
        `Assigned ${count(result.assigned.length)} to ${reviewerName}.`,
    ]
    if (result.alreadyAssigned.length)
        parts.push(`${count(result.alreadyAssigned.length)} already had them.`)
    if (result.notFound.length)
        parts.push(
            `${count(result.notFound.length)} had no submitted application.`,
        )
    if (result.failed.length)
        parts.push(
            `${count(result.failed.length)} failed (${result.error}) and ${result.failed.length === 1 ? "is" : "are"} still selected.`,
        )
    return {
        kind: result.failed.length ? "error" : "ok",
        text: parts.join(" "),
    }
}

// Shows the reviewer as pending on the given rows, matching what the API
// does: no change when they are already assigned or have scored.
export function withAssignedReviewer<T extends ApplicantListRow>(
    rows: T[],
    ids: ReadonlySet<string>,
    reviewer: { userId: string; name: string },
): T[] {
    return rows.map((row) =>
        ids.has(row.userId) &&
        !row.reviewers.some((r) => r.reviewerId === reviewer.userId)
            ? {
                  ...row,
                  reviewers: [
                      ...row.reviewers,
                      {
                          reviewerId: reviewer.userId,
                          name: reviewer.name,
                          score: null,
                          technical: null,
                          passion: null,
                          boosters: null,
                          total: null,
                      },
                  ],
              }
            : row,
    )
}
