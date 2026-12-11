import {
    AdmissionService,
    AuthService,
    ReferralService,
    type ApplicantTag,
    type ReferralEmail,
    type ReferralLink,
    type ReferralLinkCreateRequest,
    type ReferralLinkUpdateRequest,
    type Role,
} from "@/generated"
import { localPreviewEnabled } from "@/util/local-preview"
import {
    PREVIEW_USER_ID,
    previewEmailReferrals,
    previewLinks,
} from "@/util/referral-preview"
import { errorMessage } from "../admissions/review/api"

type Result<T> = { data?: T; error?: unknown }

// Turns an api-client result into its data, or throws with a readable message.
function unwrap<T>(result: Result<T>): T {
    if (result.error !== undefined && result.error !== null) {
        throw new Error(errorMessage(result.error))
    }
    return result.data as T
}

// The local preview has no API: it keeps sample data in memory
let previewEmails = previewEmailReferrals
let previewLinkRows = previewLinks

export async function loadMe(): Promise<{ id: string; roles: Role[] }> {
    if (localPreviewEnabled())
        return { id: PREVIEW_USER_ID, roles: ["STAFF", "ADMIN"] }
    return unwrap(await AuthService.getAuthRoles())
}

// Admins get the referrals of every staff member; staff get their own
export async function listEmailReferrals(
    all: boolean,
): Promise<ReferralEmail[]> {
    if (localPreviewEnabled()) return previewEmails
    return unwrap(
        all
            ? await ReferralService.getReferralEmailAll()
            : await ReferralService.getReferralEmail(),
    )
}

export async function addEmailReferral(email: string): Promise<void> {
    if (localPreviewEnabled()) {
        previewEmails = [
            {
                id: String(Date.now()).padStart(24, "0"),
                email: email.trim().toLowerCase(),
                referrerId: PREVIEW_USER_ID,
                referrerName: "Jordan Lee",
                createdAt: Date.now(),
                status: "NOT_STARTED",
                userId: null,
            },
            ...previewEmails,
        ]
        return
    }
    unwrap(await ReferralService.postReferralEmail({ body: { email } }))
}

export async function removeEmailReferral(id: string): Promise<void> {
    if (localPreviewEnabled()) {
        previewEmails = previewEmails.filter((r) => r.id !== id)
        return
    }
    unwrap(await ReferralService.deleteReferralEmailById({ path: { id } }))
}

// The admission tag of each applicant, to show next to a referral. Only
// admins can list every applicant, so this is empty when the list fails.
export async function loadApplicantTags(): Promise<Map<string, ApplicantTag>> {
    if (localPreviewEnabled()) return new Map([["preview-001", "IN_REVIEW"]])
    const result = await AdmissionService.getAdmissionApplicants()
    if (result.error || !result.data) return new Map()
    return new Map(result.data.map((a) => [a.userId, a.tag]))
}

export async function listLinks(): Promise<ReferralLink[]> {
    if (localPreviewEnabled()) return previewLinkRows
    return unwrap(await ReferralService.getReferralLink())
}

export async function createLink(
    body: ReferralLinkCreateRequest,
): Promise<void> {
    if (localPreviewEnabled()) {
        if (previewLinkRows.some((l) => l.code === body.code))
            throw new Error("A referral link with this code already exists")
        previewLinkRows = [
            {
                ...body,
                notes: body.notes ?? "",
                active: true,
                createdBy: PREVIEW_USER_ID,
                createdByName: "Jordan Lee",
                createdAt: Date.now(),
                counts: {
                    claims: 0,
                    drafts: 0,
                    submitted: 0,
                    admitted: 0,
                    rsvpAccepted: 0,
                },
            },
            ...previewLinkRows,
        ]
        return
    }
    unwrap(await ReferralService.postReferralLink({ body }))
}

export async function updateLink(
    code: string,
    body: ReferralLinkUpdateRequest,
): Promise<void> {
    if (localPreviewEnabled()) {
        previewLinkRows = previewLinkRows.map((l) =>
            l.code === code ? { ...l, ...body } : l,
        )
        return
    }
    unwrap(
        await ReferralService.putReferralLinkByCode({ path: { code }, body }),
    )
}

export async function deleteLink(code: string): Promise<void> {
    if (localPreviewEnabled()) {
        previewLinkRows = previewLinkRows.filter((l) => l.code !== code)
        return
    }
    unwrap(await ReferralService.deleteReferralLinkByCode({ path: { code } }))
}
