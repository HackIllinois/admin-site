import type {
    ApplicantTag,
    ApplicantsTagUpdateRequest,
    ApplicantsTagUpdateResponse,
} from "@/generated"
import type { ApplicantListRow } from "./admissions-list"
import { chunk } from "./bulk-assign"
import { tagLabel } from "./applicant-tags"

// The endpoint takes at most this many user ids per request
export const MAX_BULK_TAG_UPDATES = 500

export type BulkTagResult = ApplicantsTagUpdateResponse & {
    // Ids in a request that failed, to retry
    failed: string[]
    // Why the first failed request failed
    error: string | null
}

// Tags the applicants in requests of up to MAX_BULK_TAG_UPDATES ids, one
// after another. A failed request marks its ids failed; the rest still run.
export async function bulkTag(
    userIds: readonly string[],
    tag: ApplicantTag,
    reimbursementValue: number | undefined,
    send: (
        request: ApplicantsTagUpdateRequest,
    ) => Promise<ApplicantsTagUpdateResponse>,
    errorText: (error: unknown) => string,
): Promise<BulkTagResult> {
    const result: BulkTagResult = {
        updated: [],
        notFound: [],
        locked: [],
        invalidReimbursement: [],
        failed: [],
        error: null,
    }
    for (const ids of chunk([...new Set(userIds)], MAX_BULK_TAG_UPDATES)) {
        try {
            const response = await send({
                userIds: ids,
                tag,
                ...(tag === "ADMITTED_REIMBURSED"
                    ? { reimbursementValue }
                    : {}),
            })
            result.updated.push(...response.updated)
            result.notFound.push(...response.notFound)
            result.locked.push(...response.locked)
            result.invalidReimbursement.push(...response.invalidReimbursement)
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

// One line for the admin after a bulk tag change
export function bulkTagSummary(
    result: BulkTagResult,
    tag: ApplicantTag,
): { kind: "ok" | "error"; text: string } {
    const label = tagLabel(tag).replace(/\.$/, "")
    const parts = [`Tagged ${count(result.updated.length)} ${label}.`]
    if (result.notFound.length)
        parts.push(
            `${count(result.notFound.length)} had no submitted application.`,
        )
    if (result.locked.length)
        parts.push(
            `Skipped ${count(result.locked.length)} with locked decisions.`,
        )
    if (result.invalidReimbursement.length)
        parts.push(
            `Check the travel cap for ${count(result.invalidReimbursement.length)} still selected.`,
        )
    if (result.failed.length)
        parts.push(
            `${count(result.failed.length)} failed (${result.error}) and ${result.failed.length === 1 ? "is" : "are"} still selected.`,
        )
    return {
        kind:
            result.failed.length ||
            result.invalidReimbursement.length ||
            result.locked.length ||
            result.notFound.length
                ? "error"
                : "ok",
        text: parts.join(" "),
    }
}

// Shows the new tag on the given rows, matching what the API saved
export function withTag<T extends ApplicantListRow>(
    rows: T[],
    ids: ReadonlySet<string>,
    tag: ApplicantTag,
): T[] {
    return rows.map((row) => (ids.has(row.userId) ? { ...row, tag } : row))
}

// A reimbursement amount is needed for "Admitted + reimb." and must be above 0
export function validReimbursement(
    tag: ApplicantTag,
    value: number | undefined,
): boolean {
    if (tag !== "ADMITTED_REIMBURSED") return true
    return value !== undefined && Number.isFinite(value) && value > 0
}
