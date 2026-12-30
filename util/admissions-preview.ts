import type {
    ApplicantReferral,
    ApplicationReview,
    RegistrationApplicationDraft,
    Role,
    UserInfo,
} from "@/generated"
import type { ApplicantListRow } from "./admissions-list"
import { NO_REFERRAL } from "./referral"
import {
    isScoredReview,
    rubricTotal,
    type ReviewBoosters,
} from "./review-rubric"
import { APPLICANT_TRACKS } from "./applicant-tracks"
import { applicantInterest, type ApplicantInterest } from "./applicant-interest"

// Signed-in reviewer in the local preview, so the Graded mark shows there
export const PREVIEW_MY_ID = "reviewer-001"

const previewProfiles = [
    { name: "Jamie Park", school: "Northstar University" },
    { name: "Morgan Ellis", school: "Lakeside Tech" },
    { name: "Avery Brooks", school: "Cedar Valley College" },
    { name: "Quinn Patel", school: "Riverbend University" },
    { name: "Taylor Nguyen", school: "Summit Institute" },
    { name: "Reese Carter", school: "Pinecrest University" },
    { name: "Drew Wilson", school: "Eastview College" },
    { name: "Skyler Adams", school: "Westfield Tech" },
    { name: "Cameron Rivera", school: "Northstar University" },
    { name: "Emerson Kim", school: "Lakeside Tech" },
    { name: "Parker Shah", school: "Cedar Valley College" },
    { name: "Rowan Bennett", school: "Riverbend University" },
    { name: "Finley Brooks", school: "Summit Institute" },
    { name: "Kendall Davis", school: "Pinecrest University" },
    { name: "Sage Murphy", school: "Eastview College" },
    { name: "Robin Chen", school: "Westfield Tech" },
    { name: "Harper Reed", school: "Northstar University" },
    { name: "Elliot Foster", school: "Lakeside Tech" },
    { name: "Bailey Cooper", school: "Cedar Valley College" },
    { name: "Micah Turner", school: "Riverbend University" },
    { name: "Jules Ramirez", school: "Summit Institute" },
    { name: "Dakota Price", school: "Pinecrest University" },
    { name: "Arden Flores", school: "Eastview College" },
    { name: "Noah Bennett", school: "Westfield Tech" },
    { name: "Remy Lawson", school: "Northstar University" },
    { name: "Shiloh Wright", school: "Lakeside Tech" },
    { name: "Alexis Green", school: "Cedar Valley College" },
] as const

const previewTags = [
    "IN_REVIEW",
    "ADMITTED",
    "ADMITTED_REIMBURSED",
    "WAITLISTED",
    "REJECTED",
] as const

const previewReviewers = [
    { reviewerId: "reviewer-001", name: "Jordan Lee" },
    { reviewerId: "reviewer-002", name: "Sam Rivera" },
    { reviewerId: "reviewer-003", name: "Morgan Chen" },
    { reviewerId: "reviewer-004", name: "Avery Patel" },
]

function previewBoosterFlags(index: number): ReviewBoosters {
    const hackathonWinner = index % 5 === 0
    const fourPlusHackathons = index % 6 === 0
    return {
        projects: index % 2 === 0,
        bigCompany: index % 3 === 0,
        influencer: index % 7 === 0,
        hackathonWinner,
        referral: index % 4 === 1,
        autoReferral: false,
        fourPlusHackathons,
        hackathons: hackathonWinner || fourPlusHackathons,
    }
}

// Sample rows before withRubric fills in each review's scores and the average
type PreviewRow = Omit<
    ApplicantListRow,
    | "reviewers"
    | "humanTotal"
    | "referral"
    | "normalizedHumanScore"
    | "finalGrade"
    | "locked"
> & {
    reviewers: {
        reviewerId: string
        name: string | null
        score: number | null
        boosters: ReviewBoosters
    }[]
}

const previewRows: PreviewRow[] = [
    {
        userId: "preview-001",
        name: "Alex Morgan",
        email: "alex.morgan@example.test",
        school: "Example University",
        reviewers: [
            {
                reviewerId: "reviewer-001",
                name: "Jordan Lee",
                score: 8,
                boosters: previewBoosterFlags(0),
            },
        ],
        aiScore: 8.5,
        finalScore: 8,
        edited: true,
        aiGradeFailed: false,
        tag: "IN_REVIEW",
    },
    {
        userId: "preview-002",
        name: "Casey Taylor",
        email: "casey.taylor@example.test",
        school: "Sample Institute",
        reviewers: [],
        aiScore: 7.2,
        finalScore: null,
        edited: false,
        aiGradeFailed: false,
        tag: "ADMITTED",
    },
    {
        userId: "preview-003",
        name: "Riley Jordan",
        email: "riley.jordan@example.test",
        school: "Demo State University",
        reviewers: [
            {
                reviewerId: "reviewer-002",
                name: "Sam Rivera",
                score: 6,
                boosters: previewBoosterFlags(1),
            },
        ],
        aiScore: null,
        finalScore: 6,
        edited: false,
        aiGradeFailed: true,
        tag: "WAITLISTED",
    },
    ...previewProfiles.map(({ name, school }, index) => {
        const aiGradeFailed = index % 9 === 0
        const aiScore = aiGradeFailed ? null : 5 + ((index * 7) % 41) / 10
        const finalScore =
            index % 6 === 0 || aiScore === null
                ? null
                : Math.max(0, aiScore - (index % 3) * 0.5)
        const reviewer = previewReviewers[index % previewReviewers.length]
        const hasReviewer = index % 4 !== 0

        return {
            userId: `preview-${String(index + 4).padStart(3, "0")}`,
            name,
            email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.test`,
            school,
            reviewers: hasReviewer
                ? [
                      {
                          ...reviewer,
                          score: index % 7 === 0 ? null : finalScore,
                          boosters: previewBoosterFlags(index + 2),
                      },
                  ]
                : [],
            aiScore,
            finalScore,
            edited:
                aiScore !== null &&
                finalScore !== null &&
                aiScore !== finalScore,
            aiGradeFailed,
            tag: previewTags[index % previewTags.length],
        }
    }),
]

// A few sample rows are referred: by a staff member, or through a link
function previewReferral(index: number): ApplicantReferral {
    if (index % 5 === 1)
        return {
            referred: true,
            booster: true,
            emailReferrers: [{ userId: "reviewer-001", name: "Jordan Lee" }],
            link: null,
        }
    if (index % 7 === 3)
        return {
            referred: true,
            booster: false,
            emailReferrers: [],
            link: {
                code: "sample-creator",
                label: "Sample Creator, Instagram",
                givesBooster: false,
                active: true,
            },
        }
    return NO_REFERRAL
}

// Every track appears, plus a few rows with no track to show the fallback
// Scored sample reviews become booster reviews; unscored ones stay pending
function withRubric(row: PreviewRow, index: number): ApplicantListRow {
    const reviewers: ApplicantListRow["reviewers"] = row.reviewers.map(
        (review, i) => {
            if (review.score === null)
                return {
                    ...review,
                    technical: null,
                    passion: null,
                    boosters: null,
                    total: null,
                }
            const technical = 1 + ((index + i) % 5)
            const passion = 1 + ((index + i + 2) % 5)
            return {
                ...review,
                score: null,
                technical,
                passion,
                total: rubricTotal(
                    technical,
                    passion,
                    review.boosters,
                    review.boosters.fourPlusHackathons,
                ),
            }
        },
    )
    const totals = reviewers
        .map((review) => review.total)
        .filter((total): total is number => typeof total === "number")
    // Some graded sample rows show a finalized, locked grade
    const finalized = totals.length > 0 && index % 3 === 0
    const normalizedHumanScore = finalized ? 1 + ((index * 3) % 9) / 2 : null
    return {
        ...row,
        reviewers,
        referral: previewReferral(index),
        humanTotal: totals.length
            ? totals.reduce((sum, total) => sum + total, 0) / totals.length
            : null,
        normalizedHumanScore,
        finalGrade:
            normalizedHumanScore === null
                ? null
                : Math.round(
                      (0.3 * (1 + (index % 5)) + 0.7 * normalizedHumanScore) *
                          100,
                  ) / 100,
        locked: finalized,
    }
}

// Software only, hardware only, and both with each area first
const PREVIEW_INTEREST_RANKS = [
    { interestSoftware: "1", interestHardware: "0" },
    { interestSoftware: "0", interestHardware: "1" },
    { interestSoftware: "1", interestHardware: "2" },
    { interestSoftware: "2", interestHardware: "1" },
]

// The registration form rank ("1" first, "2" second, "0" not chosen) for one area
function previewRank(
    interest: ApplicantInterest | null | undefined,
    area: "software" | "hardware",
): string {
    if (!interest?.[area]) return "0"
    return interest.firstChoice === null || interest.firstChoice === area
        ? "1"
        : "2"
}

export const admissionsPreviewApplicants: ApplicantListRow[] = previewRows.map(
    (row, index) => ({
        ...withRubric(row, index),
        interest:
            index % 8 === 7
                ? null
                : applicantInterest(
                      PREVIEW_INTEREST_RANKS[
                          index % PREVIEW_INTEREST_RANKS.length
                      ],
                  ),
        track:
            index % 8 === 7
                ? null
                : APPLICANT_TRACKS[index % APPLICANT_TRACKS.length],
    }),
)

const PREVIEW_STAFF: UserInfo[] = previewReviewers.map((r) => ({
    userId: r.reviewerId,
    name: r.name,
    email: `${r.reviewerId}@example.test`,
}))

const EMPTY_BOOSTERS: NonNullable<ApplicationReview["boosters"]> = {
    projects: false,
    bigCompany: false,
    influencer: false,
    hackathonWinner: false,
    referral: false,
    autoReferral: false,
    fourPlusHackathons: false,
    hackathons: false,
}

export type PreviewReview = {
    id: string
    registration: RegistrationApplicationDraft
    details: {
        reviews: ApplicationReview[]
        humanTotal: number | null
        referral: ApplicantReferral
        aiScore: number | null
        aiReasons: string[]
        aiGradedAt: number | null
        normalizedHumanScore: number | null
        finalGrade: number | null
        locked: boolean
        finalScore: number | null
        finalScoreSetBy: string | null
        finalScoreSetAt: number | null
    }
    humanTotal: number | null
    tag: ApplicantListRow["tag"]
    track: NonNullable<ApplicantListRow["track"]> | null
    reviewers: ApplicantListRow["reviewers"]
    resumeUrl: null
    resumeError: string
    staff: UserInfo[]
    myId: string
    myRoles: Role[]
}

export function previewNextId(): string {
    return admissionsPreviewApplicants[0]?.userId ?? "preview-001"
}

// Sample review for local preview. Saving stays disabled in the page.
export function previewReview(id: string): PreviewReview | null {
    const row = admissionsPreviewApplicants.find((r) => r.userId === id)
    if (!row) return null
    const [firstName, ...rest] = row.name.split(" ")
    return {
        id,
        registration: {
            userId: id,
            firstName,
            lastName: rest.join(" ") || "Applicant",
            email: row.email,
            school: row.school,
            major: "Computer Science",
            graduate: "2028",
            hackathonsParticipated: "2",
            interestSoftware: previewRank(row.interest, "software"),
            interestHardware: previewRank(row.interest, "hardware"),
            application1: "A class project that tracks campus events.",
            application2: "I would make the campus map easier to search.",
            application3: "I want to meet people and ship something small.",
        },
        details: {
            reviews: row.reviewers.filter(isScoredReview).map((r) => ({
                score: r.score,
                technical: r.technical,
                passion: r.passion,
                boosters: r.boosters ?? EMPTY_BOOSTERS,
                total: r.total,
                reviewerId: r.reviewerId,
            })),
            humanTotal: row.humanTotal,
            referral: row.referral ?? NO_REFERRAL,
            aiScore: row.aiScore,
            aiReasons: row.aiScore === null ? [] : ["Clear project writeup"],
            aiGradedAt: row.aiScore === null ? null : 1_735_689_600_000,
            normalizedHumanScore: row.normalizedHumanScore,
            finalGrade: row.finalGrade,
            locked: row.locked,
            finalScore: row.finalScore,
            finalScoreSetBy: null,
            finalScoreSetAt: null,
        },
        humanTotal: row.humanTotal,
        tag: row.tag,
        track: row.track ?? null,
        reviewers: row.reviewers,
        resumeUrl: null,
        resumeError: "Local preview has no resume.",
        staff: PREVIEW_STAFF,
        myId: PREVIEW_MY_ID,
        myRoles: ["STAFF"],
    }
}
