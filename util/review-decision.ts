import type { ApplicantTag, ApplicantTagUpdateRequest } from "@/generated"

// Body for PUT /admission/applicants/{id}/tag/. Only ADMITTED_REIMBURSED
// takes an amount.
export function tagRequest(
    tag: ApplicantTag,
    reimbursement: number,
): ApplicantTagUpdateRequest {
    return tag === "ADMITTED_REIMBURSED"
        ? { tag, reimbursementValue: reimbursement }
        : { tag }
}

// Positive dollar amount, or null when the text is not one.
export function parseReimbursement(text: string): number | null {
    const trimmed = text.trim()
    if (trimmed === "") return null
    const value = Number(trimmed)
    return Number.isFinite(value) && value > 0 ? value : null
}

// The backend refuses to remove a reviewer who has scored, on either scale
export function canRemoveReviewer(scored: boolean): boolean {
    return !scored
}

export function initials(name: string): string {
    const letters = name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join("")
    return letters || "?"
}

// The loaded decision is only overwritten when the staff member changed it.
// An amount typed for "Admitted + reimb." also counts as a change.
export function shouldSendDecision(
    initial: ApplicantTag,
    selected: ApplicantTag,
    reimbursementText: string,
): boolean {
    if (selected !== initial) return true
    return selected === "ADMITTED_REIMBURSED" && reimbursementText.trim() !== ""
}
