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

type TravelCap = number | null | undefined

// Switching tags must not replace a saved amount or an admin's edit.
export function suggestedReimbursement(
    current: string,
    requested: boolean | undefined,
    cap: TravelCap,
): string {
    return !current && requested && cap != null ? String(cap) : current
}

export function parseReimbursement(
    text: string,
    cap: TravelCap,
): number | null {
    const trimmed = text.trim()
    if (trimmed === "") return null
    const value = Number(trimmed)
    return cap != null && Number.isFinite(value) && value > 0 && value <= cap
        ? value
        : null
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

// Keep the stored decision when an admin changes only their review.
export function shouldSendDecision(
    initial: ApplicantTag,
    selected: ApplicantTag,
    reimbursementText: string,
    originalAmount?: number,
): boolean {
    if (selected !== initial) return true
    if (selected !== "ADMITTED_REIMBURSED") return false
    if (!reimbursementText.trim()) return originalAmount !== undefined
    return Number(reimbursementText) !== originalAmount
}
