import assert from "node:assert/strict"
import { test } from "node:test"
import type { Applicant } from "../generated"
import {
    applicantInterest,
    interestLabel,
    matchesInterest,
} from "../util/applicant-interest"
import {
    filterApplicants,
    interestCounts,
    withApplicationDetails,
} from "../util/admissions-list"

test("applicantInterest counts answers of 1 or 2 as interested", () => {
    assert.deepEqual(
        applicantInterest({ interestSoftware: "2", interestHardware: "0" }),
        { software: true, hardware: false },
    )
    assert.deepEqual(
        applicantInterest({ interestSoftware: "1", interestHardware: "1" }),
        { software: true, hardware: true },
    )
    assert.deepEqual(applicantInterest({}), {
        software: false,
        hardware: false,
    })
    assert.equal(applicantInterest(undefined), null)
})

test("matchesInterest: software and hardware include both, both needs both", () => {
    const both = { software: true, hardware: true }
    const sw = { software: true, hardware: false }
    assert.equal(matchesInterest(both, "software"), true)
    assert.equal(matchesInterest(both, "hardware"), true)
    assert.equal(matchesInterest(both, "both"), true)
    assert.equal(matchesInterest(sw, "hardware"), false)
    assert.equal(matchesInterest(sw, "both"), false)
    assert.equal(matchesInterest(null, "software"), false)
    assert.equal(matchesInterest(null, "all"), true)
})

function row(userId: string): Applicant {
    return {
        userId,
        name: userId,
        email: `${userId}@example.com`,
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
    }
}

const rows = withApplicationDetails(
    [row("sw"), row("hw"), row("both"), row("none"), row("missing")],
    [
        { userId: "sw", interestSoftware: "2", interestHardware: "0" },
        { userId: "hw", interestSoftware: "0", interestHardware: "1" },
        { userId: "both", interestSoftware: "2", interestHardware: "2" },
        { userId: "none", interestSoftware: "0", interestHardware: "0" },
    ],
    [],
)

test("filterApplicants filters by software/hardware interest", () => {
    const f = (interest: "all" | "software" | "hardware" | "both") =>
        filterApplicants(rows, {
            query: "",
            reviewer: "all",
            tag: "all",
            interest,
        }).map((r) => r.userId)
    assert.deepEqual(f("software"), ["sw", "both"])
    assert.deepEqual(f("hardware"), ["hw", "both"])
    assert.deepEqual(f("both"), ["both"])
    assert.equal(f("all").length, 5)
})

test("interestCounts counts each option", () => {
    assert.deepEqual(interestCounts(rows, "all"), {
        all: 5,
        software: 2,
        hardware: 2,
        both: 1,
    })
})

test("interestLabel describes the applicant's choice", () => {
    assert.equal(
        interestLabel({ software: true, hardware: true }),
        "Software & hardware",
    )
    assert.equal(interestLabel({ software: true, hardware: false }), "Software")
    assert.equal(interestLabel({ software: false, hardware: true }), "Hardware")
    assert.equal(interestLabel({ software: false, hardware: false }), "Neither")
    assert.equal(interestLabel(null), "—")
})
