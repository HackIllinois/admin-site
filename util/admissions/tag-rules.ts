import type { Applicant, ApplicantTag } from "@/generated"

export type DecisionLock =
    | NonNullable<Applicant["decisionLock"]>
    | { state: "unknown" }

// The API enforces the same rule against the applicant's current tag.
export function canSetTag(
    isAdmin: boolean,
    saved: ApplicantTag,
    next: ApplicantTag,
): boolean {
    return (
        isAdmin ||
        next === saved ||
        (saved === "IN_REVIEW" && next === "WAITLISTED")
    )
}

// Only admins may move an applicant off an emailed waitlist.
export function isTagLocked(
    lock: DecisionLock | undefined,
    isAdmin: boolean,
): boolean {
    return (
        lock !== undefined &&
        (!isAdmin || lock.state !== "sent" || lock.tagFinal)
    )
}

export function lockReason(lock: DecisionLock, isAdmin: boolean): string {
    if (lock.state === "unknown")
        return "Could not verify the decision. Reload before editing."
    if (lock.state === "sending")
        return "A decision email is being sent. The tag and grades are locked."
    if (lock.tagFinal)
        return "The decision email was sent. The tag and grades are final."
    return isAdmin
        ? "A waitlist email was sent, so the grades are final. You can still change the tag. A new decision needs its own email."
        : "A waitlist email was sent, so the grades are final. Only admins can change the tag now."
}
