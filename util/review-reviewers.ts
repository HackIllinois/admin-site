import type { Applicant, UserInfo } from "@/generated"
import { isScoredReview, reviewStatus } from "@/util/review-rubric"

export type ReviewerRow = {
    reviewerId: string
    name: string
    // True for a rubric review or a legacy single-score review
    scored: boolean
    status: string
    isMe: boolean
}

// Chips come from the applicant list row, which also holds pending reviewers.
export function reviewerRows(
    reviewers: Applicant["reviewers"] | undefined,
    names: Map<string, string>,
    myId: string,
): ReviewerRow[] {
    return (reviewers ?? []).map((r) => ({
        reviewerId: r.reviewerId,
        name: r.name ?? names.get(r.reviewerId) ?? r.reviewerId,
        scored: isScoredReview(r),
        status: reviewStatus(r),
        isMe: r.reviewerId === myId,
    }))
}

// Label for an assign menu. The signed-in admin is marked so they can pick
// themselves without hunting through the staff list.
export function reviewerChoiceLabel(user: UserInfo, myId: string): string {
    if (user.userId !== myId) return user.name
    return user.name === "You" ? "You" : `${user.name} (you)`
}

// Staff and admins an admin can assign, including themselves. Adonix accepts
// STAFF or ADMIN reviewers. If the signed-in admin is missing from the staff
// list, they still appear as You.
export function reviewerChoices(staff: UserInfo[], myId: string): UserInfo[] {
    const me = staff.find((user) => user.userId === myId) ?? {
        userId: myId,
        name: "You",
        email: "",
    }
    const others = staff
        .filter((user) => user.userId !== myId)
        .sort((a, b) => a.name.localeCompare(b.name))
    return [me, ...others]
}

// People who can still be added on a review: the assign list, minus anyone
// already assigned.
export function assignableReviewers(
    staff: UserInfo[],
    assignedIds: ReadonlySet<string>,
    myId: string,
): UserInfo[] {
    return reviewerChoices(staff, myId).filter(
        (user) => !assignedIds.has(user.userId),
    )
}
