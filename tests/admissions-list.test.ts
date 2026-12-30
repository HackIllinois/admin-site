import assert from "node:assert/strict"
import { test } from "node:test"
import type { Applicant } from "../generated"
import {
    aiScoreText,
    canAssignApplicant,
    applicantPage,
    computeStats,
    filterApplicants,
    highlightParts,
    reviewerNames,
    reviewerOptions,
    schoolOptions,
    tagCounts,
    type ApplicantListRow,
} from "../util/admissions-list"
import type { ReviewBoosters } from "../util/review-rubric"

type Reviewer = ApplicantListRow["reviewers"][number]

// A reviewer entry with no booster scores unless given
function review(
    r: Pick<Reviewer, "reviewerId" | "name" | "score"> & Partial<Reviewer>,
): Reviewer {
    return {
        technical: null,
        passion: null,
        boosters: null,
        total: null,
        ...r,
    }
}

function row(over: Partial<ApplicantListRow>): ApplicantListRow {
    return {
        userId: "u1",
        name: "Priya Sharma",
        email: "priya@example.com",
        school: "UIUC",
        reviewers: [],
        aiScore: null,
        humanTotal: null,
        referral: {
            referred: false,
            booster: false,
            emailReferrers: [],
            link: null,
        },
        aiGradeFailed: false,
        normalizedHumanScore: null,
        finalGrade: null,
        locked: false,
        finalScore: null,
        edited: false,
        tag: "IN_REVIEW",
        ...over,
    }
}

test("grade sorting ranks all matches before paging and keeps missing grades last", () => {
    const applicants = [
        row({}),
        ...Array.from({ length: 51 }, (_, i) =>
            row({ finalGrade: 1 + i / 20 }),
        ),
        row({ tag: "REJECTED", finalGrade: 5 }),
    ]
    const filters = { query: "", reviewer: "all", tag: "IN_REVIEW" } as const
    const descending = filterApplicants(applicants, filters, "descending")
    assert.equal(applicantPage(descending, 1).rows[0].finalGrade, 3.5)
    assert.equal(applicantPage(descending, 2).rows[1].finalGrade, null)
    const ascending = filterApplicants(applicants, filters, "ascending")
    assert.equal(ascending[0].finalGrade, 1)
    assert.equal(ascending.at(-1)?.finalGrade, null)
})

const rows: Applicant[] = [
    row({
        userId: "a",
        reviewers: [
            review({ reviewerId: "r1", name: "Rae Reviewer", score: 4 }),
        ],
        aiScore: 4,
        edited: true,
        tag: "ADMITTED",
    }),
    row({
        userId: "b",
        name: "Marcus Johnson",
        email: "marcusj@example.com",
        school: "Purdue University",
        reviewers: [
            review({ reviewerId: "r2", name: null, score: null }),
            review({ reviewerId: "r1", name: "Rae Reviewer", score: null }),
        ],
        aiScore: 3,
    }),
    row({
        userId: "c",
        name: "Sofia Reyes",
        email: "sofia@example.com",
        school: "Northwestern",
        tag: "REJECTED",
    }),
]

test("computeStats counts total, AI graded and person-checked without comparing human and AI scores", () => {
    assert.deepEqual(computeStats(rows), {
        total: 3,
        aiGraded: 2,
        checked: 1,
    })
})

test("computeStats handles an empty list", () => {
    assert.deepEqual(computeStats([]), {
        total: 0,
        aiGraded: 0,
        checked: 0,
    })
})

test("filterApplicants searches name, email and school, ignoring case", () => {
    const f = (query: string) =>
        filterApplicants(rows, { query, reviewer: "all", tag: "all" }).map(
            (r) => r.userId,
        )
    assert.deepEqual(f("MARCUS"), ["b"])
    assert.deepEqual(f("sofia@"), ["c"])
    assert.deepEqual(f("purdue"), ["b"])
    assert.deepEqual(f("  "), ["a", "b", "c"])
    assert.deepEqual(f("zzz"), [])
})

test("filterApplicants puts prefix matches first, then word starts", () => {
    const list = [
        row({ userId: "contains", name: "Diana Ruiz", email: "d@x.com" }),
        row({ userId: "word", name: "Ana Mari", email: "z@x.com" }),
        row({ userId: "prefix", name: "Mariana Lopez", email: "m@x.com" }),
        row({ userId: "other", name: "Kai Chen", email: "kai@x.com" }),
    ]
    const ids = filterApplicants(list, {
        query: "mari",
        reviewer: "all",
        tag: "all",
    }).map((r) => r.userId)
    assert.deepEqual(ids, ["prefix", "word"])
    const ana = filterApplicants(list, {
        query: "ana",
        reviewer: "all",
        tag: "all",
    }).map((r) => r.userId)
    assert.deepEqual(ana, ["word", "contains", "prefix"])
})

test("filterApplicants tolerates null fields from the API", () => {
    const broken = row({
        userId: "n",
        school: null as unknown as string,
        name: null as unknown as string,
    })
    const ids = filterApplicants([broken], {
        query: "priya",
        reviewer: "all",
        tag: "all",
    }).map((r) => r.userId)
    assert.deepEqual(ids, ["n"])
})

test("highlightParts marks every case-insensitive match", () => {
    assert.deepEqual(highlightParts("Ana Banana", "AN"), [
        { text: "An", match: true },
        { text: "a B", match: false },
        { text: "an", match: true },
        { text: "an", match: true },
        { text: "a", match: false },
    ])
    assert.deepEqual(highlightParts("UIUC", " "), [
        { text: "UIUC", match: false },
    ])
    assert.deepEqual(highlightParts(null, "x"), [])
})

test("filterApplicants filters by reviewer, unassigned and tag", () => {
    const f = (reviewer: string, tag: "all" | Applicant["tag"] = "all") =>
        filterApplicants(rows, { query: "", reviewer, tag }).map(
            (r) => r.userId,
        )
    assert.deepEqual(f("r1"), ["a", "b"])
    assert.deepEqual(f("none"), ["c"])
    assert.deepEqual(f("r1", "ADMITTED"), ["a"])
    assert.deepEqual(f("all", "REJECTED"), ["c"])
})

test("filterApplicants combines school and booster filters", () => {
    const boosters = (
        flags: Partial<ReviewBoosters>,
    ): ApplicantListRow["reviewers"][number]["boosters"] => ({
        projects: false,
        bigCompany: false,
        influencer: false,
        hackathonWinner: false,
        referral: false,
        autoReferral: false,
        fourPlusHackathons: false,
        hackathons: false,
        ...flags,
    })
    const applicants: ApplicantListRow[] = [
        row({
            userId: "projects",
            school: "UIUC",
            reviewers: [
                review({
                    reviewerId: "r1",
                    name: "Rae Reviewer",
                    score: 4,
                    boosters: boosters({ projects: true }),
                }),
            ],
        }),
        row({
            userId: "hackathons",
            school: "Purdue University",
            reviewers: [
                review({
                    reviewerId: "r2",
                    name: "Sam Reviewer",
                    score: 4,
                    boosters: boosters({ hackathons: true }),
                }),
            ],
        }),
        row({
            userId: "none",
            school: "UIUC",
        }),
    ]
    const ids = filterApplicants(applicants, {
        query: "",
        reviewer: "all",
        tag: "all",
        school: "uiuc",
        boosters: ["projects", "hackathons"],
    }).map((applicant) => applicant.userId)
    assert.deepEqual(ids, ["projects"])
    assert.deepEqual(
        filterApplicants(applicants, {
            query: "",
            reviewer: "all",
            tag: "all",
            boosters: ["projects", "hackathons"],
        }).map((applicant) => applicant.userId),
        ["projects", "hackathons"],
    )
})

test("filterApplicants does not change its input", () => {
    const copy = JSON.stringify(rows)
    filterApplicants(rows, { query: "a", reviewer: "r1", tag: "all" })
    assert.equal(JSON.stringify(rows), copy)
})

test("tagCounts reflect the reviewer filter", () => {
    assert.deepEqual(tagCounts(rows, "all"), {
        all: 3,
        IN_REVIEW: 1,
        ADMITTED: 1,
        ADMITTED_REIMBURSED: 0,
        WAITLISTED: 0,
        REJECTED: 1,
    })
    assert.deepEqual(tagCounts(rows, "r1"), {
        all: 2,
        IN_REVIEW: 1,
        ADMITTED: 1,
        ADMITTED_REIMBURSED: 0,
        WAITLISTED: 0,
        REJECTED: 0,
    })
    assert.equal(tagCounts(rows, "none").all, 1)
})

test("reviewerOptions lists All, Unassigned, then unique reviewers sorted by id, labeled by name or id", () => {
    assert.deepEqual(reviewerOptions(rows), [
        { value: "all", label: "All reviewers" },
        { value: "none", label: "Unassigned" },
        { value: "r1", label: "Rae Reviewer" },
        { value: "r2", label: "r2" },
    ])
})

test("schoolOptions lists unique non-empty schools alphabetically", () => {
    assert.deepEqual(
        schoolOptions([
            row({ school: "UIUC" }),
            row({ school: "Purdue University" }),
            row({ school: " uiuc " }),
            row({ school: "" }),
        ]),
        [
            { value: "", label: "All schools" },
            { value: "Purdue University", label: "Purdue University" },
            { value: "UIUC", label: "UIUC" },
        ],
    )
})

test("AI scores wait for the signed-in admin's saved assessment", () => {
    const mine = review({ reviewerId: "me", name: null, score: null })
    const other = review({ reviewerId: "other", name: null, score: 5 })
    const applicant = row({ aiScore: 4, reviewers: [other, mine] })
    assert.equal(aiScoreText(applicant, "me"), "")
    assert.equal(aiScoreText(applicant, undefined), "")
    assert.equal(aiScoreText(applicant, "other"), "4")

    mine.technical = 3
    assert.equal(aiScoreText(applicant, "me"), "")
    mine.passion = 2
    assert.equal(aiScoreText(applicant, "me"), "4")
    applicant.aiScore = null
    assert.equal(aiScoreText(applicant, "me"), "")
    applicant.aiGradeFailed = true
    assert.equal(aiScoreText(applicant, "me"), "")
})

test("the AI graded count includes grades that are still hidden", () => {
    const hidden = row({ aiScore: null, aiGraded: true })
    const pending = row({ aiScore: null, aiGraded: false })
    assert.equal(computeStats([hidden, pending]).aiGraded, 1)
})

test("reviewerNames shows names, with the id when the name is unknown", () => {
    assert.equal(
        reviewerNames(
            row({
                reviewers: [
                    review({
                        reviewerId: "r1",
                        name: "Rae Reviewer",
                        score: 4,
                    }),
                    review({ reviewerId: "r9", name: null, score: null }),
                ],
            }),
        ),
        "Rae Reviewer, r9",
    )
})

test("filterApplicants filters by referral source, and the referral booster filter needs no review", () => {
    const staffReferral = {
        referred: true,
        booster: true,
        emailReferrers: [{ userId: "s1", name: "Sam Staff" }],
        link: null,
    }
    const linkReferral = {
        referred: true,
        booster: false,
        emailReferrers: [],
        link: {
            code: "jane-doe",
            label: "Jane Doe",
            givesBooster: false,
            active: true,
        },
    }
    const applicants: ApplicantListRow[] = [
        row({ userId: "by-staff", referral: staffReferral }),
        row({ userId: "by-link", referral: linkReferral }),
        row({ userId: "nobody" }),
    ]
    const ids = (filters: Partial<Parameters<typeof filterApplicants>[1]>) =>
        filterApplicants(applicants, {
            query: "",
            reviewer: "all",
            tag: "all",
            ...filters,
        }).map((r) => r.userId)

    assert.deepEqual(ids({}), ["by-staff", "by-link", "nobody"])
    assert.deepEqual(ids({ referralSource: "all" }), [
        "by-staff",
        "by-link",
        "nobody",
    ])
    assert.deepEqual(ids({ referralSource: "any" }), ["by-staff", "by-link"])
    assert.deepEqual(ids({ referralSource: "none" }), ["nobody"])
    assert.deepEqual(ids({ referralSource: "link:jane-doe" }), ["by-link"])
    assert.deepEqual(ids({ referralSource: "link:other" }), [])
    assert.deepEqual(ids({ referralSource: "email:s1" }), ["by-staff"])
    // Only the staff referral gives the booster, and nobody is reviewed yet
    assert.deepEqual(ids({ boosters: ["referral"] }), ["by-staff"])
})

test("reviewer and decision filters match any choice within each group, and require both groups", () => {
    const reviewer = ["none", "r2"]
    assert.deepEqual(
        filterApplicants(rows, {
            query: "",
            reviewer,
            tag: ["ADMITTED", "REJECTED"],
        }).map((r) => r.userId),
        ["c"],
    )
    assert.equal(tagCounts(rows, reviewer).all, 2)
    // A row with both reviewers counts only once.
    assert.equal(tagCounts(rows, ["r1", "r2"]).all, 2)
    assert.deepEqual(
        filterApplicants(rows, { query: "", reviewer: [], tag: [] }),
        rows,
    )
})

test("school, track, interest, and referral filters each accept several choices and keep search order", () => {
    const list = [
        row({
            userId: "first",
            school: "UIUC",
            name: "Anna Lee",
            track: "PRO_DONE",
            interest: {
                software: true,
                hardware: false,
                firstChoice: "software",
            },
        }),
        row({
            userId: "second",
            school: "Purdue",
            name: "Lee Davis",
            track: "PRO_NOT_DONE",
            interest: {
                software: false,
                hardware: true,
                firstChoice: "hardware",
            },
            referral: {
                referred: true,
                booster: true,
                link: null,
                emailReferrers: [{ userId: "s1", name: null }],
            },
        }),
        row({
            userId: "differentTrack",
            name: "Lee",
            track: "GENERAL",
            interest: {
                software: true,
                hardware: true,
                firstChoice: "software",
            },
        }),
        row({
            userId: "otherSchool",
            name: "Lee",
            school: "UIC",
            track: "PRO_DONE",
            interest: {
                software: true,
                hardware: false,
                firstChoice: "software",
            },
        }),
        row({
            userId: "otherInterest",
            name: "Lee",
            track: "PRO_DONE",
            interest: { software: false, hardware: false, firstChoice: null },
        }),
        row({
            userId: "otherReferral",
            name: "Lee",
            track: "PRO_DONE",
            interest: {
                software: true,
                hardware: false,
                firstChoice: "software",
            },
            referral: {
                referred: true,
                booster: true,
                link: null,
                emailReferrers: [{ userId: "s2", name: null }],
            },
        }),
    ]
    const matches = filterApplicants(list, {
        query: "lee",
        reviewer: [],
        tag: [],
        school: ["  uiUC ", "PURDUE"],
        track: ["PRO_DONE", "PRO_NOT_DONE"],
        interest: ["hardware", "software"],
        referralSource: ["none", "email:s1"],
    })
    assert.deepEqual(
        matches.map((r) => r.userId),
        ["second", "first"],
    )
})

test("applicantPage shows 50 matches in order and clamps pages when the result shrinks", () => {
    const list = Array.from({ length: 230 }, (_, i) =>
        row({ userId: String(i) }),
    )
    assert.deepEqual(applicantPage(list, 1), {
        rows: list.slice(0, 50),
        page: 1,
        totalPages: 5,
        first: 1,
    })
    assert.deepEqual(applicantPage(list, 2), {
        rows: list.slice(50, 100),
        page: 2,
        totalPages: 5,
        first: 51,
    })
    assert.deepEqual(applicantPage(list, 7), {
        rows: list.slice(200),
        page: 5,
        totalPages: 5,
        first: 201,
    })
    assert.deepEqual(applicantPage([], 3), {
        rows: [],
        page: 1,
        totalPages: 1,
        first: 0,
    })
})

test("assignment skips both sent and pending decision emails", () => {
    const open = row({ userId: "open" })
    const sent = {
        ...open,
        userId: "sent",
        decisionLock: { state: "sent" as const, tagFinal: true },
    }
    const pending = {
        ...open,
        userId: "sending",
        decisionLock: { state: "sending" as const, tagFinal: true },
    }
    assert.deepEqual(
        [open, sent, pending].filter(canAssignApplicant).map((r) => r.userId),
        ["open"],
    )
})
