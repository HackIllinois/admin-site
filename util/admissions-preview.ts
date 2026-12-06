import type { ApplicantListRow, ApplicantBoosterFlags } from "./admissions-list"
import { APPLICANT_TRACKS } from "./applicant-tracks"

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

function previewBoosterFlags(index: number): ApplicantBoosterFlags {
    const hackathonWinner = index % 5 === 0
    const fourPlusHackathons = index % 6 === 0
    return {
        projects: index % 2 === 0,
        bigCompany: index % 3 === 0,
        influencer: index % 7 === 0,
        hackathonWinner,
        fourPlusHackathons,
        hackathons: hackathonWinner || fourPlusHackathons,
    }
}

const previewRows: ApplicantListRow[] = [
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

// Every track appears, plus a few rows with no track to show the fallback
export const admissionsPreviewApplicants: ApplicantListRow[] = previewRows.map(
    (row, index) => ({
        ...row,
        track:
            index % 8 === 7
                ? null
                : APPLICANT_TRACKS[index % APPLICANT_TRACKS.length],
    }),
)
