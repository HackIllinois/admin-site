// Sample referral data for the local preview, which has no API
import type { ReferralEmail, ReferralLink } from "@/generated"

export const PREVIEW_USER_ID = "reviewer-001"

export const previewEmailReferrals: ReferralEmail[] = [
    {
        id: "000000000000000000000001",
        email: "alex.morgan@example.test",
        referrerId: PREVIEW_USER_ID,
        referrerName: "Jordan Lee",
        createdAt: Date.UTC(2026, 11, 1),
        status: "SUBMITTED",
        userId: "preview-001",
    },
    {
        id: "000000000000000000000002",
        email: "casey.taylor@example.test",
        referrerId: "reviewer-002",
        referrerName: "Sam Rivera",
        createdAt: Date.UTC(2026, 11, 3),
        status: "DRAFT",
        userId: "preview-002",
    },
    {
        id: "000000000000000000000003",
        email: "not.yet@example.test",
        referrerId: PREVIEW_USER_ID,
        referrerName: "Jordan Lee",
        createdAt: Date.UTC(2026, 11, 5),
        status: "NOT_STARTED",
        userId: null,
    },
]

export const previewLinks: ReferralLink[] = [
    {
        code: "sample-creator",
        label: "Sample Creator, Instagram",
        givesBooster: false,
        active: true,
        notes: "Reposts the registration reel in January.",
        createdBy: PREVIEW_USER_ID,
        createdByName: "Jordan Lee",
        createdAt: Date.UTC(2026, 11, 2),
        counts: {
            claims: 48,
            drafts: 9,
            submitted: 27,
            admitted: 11,
            rsvpAccepted: 6,
        },
    },
    {
        code: "partner-club",
        label: "Partner Club newsletter",
        givesBooster: true,
        active: false,
        notes: "",
        createdBy: PREVIEW_USER_ID,
        createdByName: "Jordan Lee",
        createdAt: Date.UTC(2026, 11, 4),
        counts: {
            claims: 0,
            drafts: 0,
            submitted: 0,
            admitted: 0,
            rsvpAccepted: 0,
        },
    },
]
