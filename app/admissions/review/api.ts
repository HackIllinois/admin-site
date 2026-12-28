import {
    AdmissionService,
    AuthService,
    RegistrationService,
    ResumeService,
    type AiGradeRequest,
    type Applicant,
    type ApplicantTag,
    type ApplicantsReviewerAssignRequest,
    type ApplicantsTagUpdateRequest,
    type ApplicationReviewDetails,
    type RegistrationApplicationDraft,
    type Role,
    type UserInfo,
} from "@/generated"
import { reviewerZScores } from "@/util/admissions/reviewer-scores"
import type { DecisionLock } from "@/util/admissions/tag-rules"
import { hasAdminAccess } from "@/util/staff-access"
import type { RubricReviewRequest } from "@/util/review-rubric"
import { applicantTrack, type ApplicantTrack } from "@/util/applicant-tracks"
import { resumeMessage } from "@/util/resume-status"
import { tagRequest } from "@/util/review-decision"
import { localPreviewEnabled } from "@/util/local-preview"
import { previewNextId, previewReview } from "@/util/admissions-preview"

export type ReviewData = {
    id: string
    registration: RegistrationApplicationDraft
    details: ApplicationReviewDetails
    // Average total across reviewers who scored with boosters
    humanTotal: number | null
    tag: ApplicantTag
    lock: DecisionLock | undefined
    reimbursement?: number
    reimbursementCap: Applicant["reimbursementCap"]
    track: ApplicantTrack | null
    reviewers: Applicant["reviewers"]
    reviewerScores: Map<string, number>
    resumeUrl: string | null
    resumeError: string | null
    staff: UserInfo[]
    myId: string
    myRoles: Role[]
}

type Result<T> = { data?: T; error?: unknown }

// Turns an api-client result into its data, or throws with a readable message.
function unwrap<T>(result: Result<T>): T {
    if (result.error !== undefined && result.error !== null) {
        throw new Error(errorMessage(result.error))
    }
    return result.data as T
}

export function errorMessage(error: unknown): string {
    if (error instanceof Error) return error.message
    if (typeof error === "string") return error
    if (error && typeof error === "object") {
        const e = error as { message?: unknown; error?: unknown }
        if (typeof e.message === "string") return e.message
        if (typeof e.error === "string") return e.error
    }
    return "Something went wrong"
}

export async function fetchNextId(): Promise<string> {
    if (localPreviewEnabled()) return previewNextId()
    const next = unwrap(await AdmissionService.getAdmissionReviewNext())
    return next.userId
}

// An absent decision is a known result. A failed lookup leaves Pro completion unknown.
async function loadReviewDecision(id: string) {
    try {
        const { data, error, response } =
            await AdmissionService.getAdmissionRsvpById({ path: { id } })
        if (data) return data
        if (response?.status === 404 && error?.error === "DecisionNotFound")
            return undefined
    } catch {
        // The rest of the review can still load when the request fails.
    }
    return null
}

export async function loadReview(id: string): Promise<ReviewData> {
    if (localPreviewEnabled()) {
        const preview = previewReview(id)
        if (!preview) throw new Error("No applicant to review.")
        return {
            ...preview,
            reviewerScores: new Map(),
            lock: undefined,
            reimbursementCap: undefined,
        }
    }
    const currentUser = unwrap(await AuthService.getAuthRoles())
    const [registration, details, applicants, staff, resume, decision] =
        await Promise.all([
            RegistrationService.getRegistrationUseridById({ path: { id } }),
            AdmissionService.getAdmissionReviewById({ path: { id } }),
            AdmissionService.getAdmissionApplicants(),
            hasAdminAccess(currentUser.roles)
                ? AuthService.getAuthRolesListInfoByRole({
                      path: { role: "STAFF" },
                  })
                : null,
            ResumeService.getResumeDownloadById({ path: { id } }),
            loadReviewDecision(id),
        ])

    const allRows = unwrap(applicants)
    const row = allRows.find((a) => a.userId === id)
    const reg = unwrap(registration)
    const reviewDetails = unwrap(details)
    const resumeUrl = resume.error ? null : (resume.data?.url ?? null)
    return {
        id,
        registration: reg,
        details: reviewDetails,
        humanTotal: reviewDetails.humanTotal,
        tag: row?.tag ?? "IN_REVIEW",
        lock:
            !row ||
            decision === null ||
            (decision?.emailSent && !row.decisionLock)
                ? { state: "unknown" }
                : row.decisionLock,
        reimbursementCap: row?.reimbursementCap,
        reimbursement:
            row?.tag === "ADMITTED_REIMBURSED"
                ? decision?.reimbursementValue
                : undefined,
        track: applicantTrack(reg, decision),
        // Pending (unscored) reviewers appear here, not in the review details.
        reviewers: row?.reviewers ?? [],
        reviewerScores: hasAdminAccess(currentUser.roles)
            ? reviewerZScores(allRows, row?.reviewers ?? [])
            : new Map(),
        // A missing resume is not fatal; the page shows a note instead.
        resumeUrl,
        resumeError: resumeUrl ? null : resumeMessage(resume.response?.status),
        staff: staff ? unwrap(staff).userInfo : [],
        myId: currentUser.id,
        myRoles: currentUser.roles,
    }
}

export async function fetchResumeUrl(id: string): Promise<string> {
    const { data, response } = await ResumeService.getResumeDownloadById({
        path: { id },
    })
    if (!data?.url) {
        throw new Error(resumeMessage(response?.status))
    }

    return data.url
}

export async function addReviewer(id: string, reviewerId: string) {
    unwrap(
        await AdmissionService.putAdmissionReviewByIdReviewers({
            path: { id },
            body: { reviewerId },
        }),
    )
}

export async function bulkAssignReviewer(
    request: ApplicantsReviewerAssignRequest,
) {
    return unwrap(
        await AdmissionService.putAdmissionApplicantsReviewers({
            body: request,
        }),
    )
}

// Admin only. Grades up to `limit` of the given applications with AI
export async function aiGrade(request: AiGradeRequest) {
    return unwrap(
        await AdmissionService.postAdmissionAiGrade({ body: request }),
    )
}

// Admin only. Gives every graded application its final grade and locks it
export async function finalizeGrades() {
    return unwrap(await AdmissionService.postAdmissionFinalize())
}

// Admin only. Sets one tag on many applicants; never emails them
export async function bulkSetTag(request: ApplicantsTagUpdateRequest) {
    return unwrap(
        await AdmissionService.putAdmissionApplicantsTag({ body: request }),
    )
}

export async function removeReviewer(id: string, reviewerId: string) {
    unwrap(
        await AdmissionService.deleteAdmissionReviewByIdReviewersByReviewerId({
            path: { id, reviewerId },
        }),
    )
}

// Saves this reviewer's technical, passion and booster scores
export async function submitRubric(id: string, request: RubricReviewRequest) {
    unwrap(
        await AdmissionService.putAdmissionReviewById({
            path: { id },
            body: request,
        }),
    )
}

// Sets the tag with the silent tag endpoint. It never emails the applicant.
export async function submitTag(
    id: string,
    tag: ApplicantTag,
    reimbursement: number,
): Promise<ApplicantTag> {
    const updated = unwrap(
        await AdmissionService.putAdmissionApplicantsByIdTag({
            path: { id },
            body: tagRequest(tag, reimbursement),
        }),
    )
    return updated.tag
}
