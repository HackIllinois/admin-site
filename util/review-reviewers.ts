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

// Staff who can be added as a reviewer: adonix only accepts STAFF reviewers
// (PR #423). Leaves out you and anyone already assigned.
export function assignableReviewers(
    staff: UserInfo[],
    assignedIds: ReadonlySet<string>,
    myId: string,
): UserInfo[] {
    return staff.filter(
        (user) => user.userId !== myId && !assignedIds.has(user.userId),
    )
}
