import assert from "node:assert/strict"
import { test } from "node:test"
import type { Applicant } from "../generated"
import {
    applicantInterest,
    interestLabel,
    interestTags,
    matchesInterest,
} from "../util/applicant-interest"
import {
    filterApplicants,
    interestCounts,
    withApplicationDetails,
} from "../util/admissions-list"

// The form ranks each chosen area: "1" is the first choice, "2" the second,
// "0" not chosen
test("applicantInterest reads which areas were chosen and the first choice", () => {
    assert.deepEqual(
        applicantInterest({ interestSoftware: "1", interestHardware: "0" }),
        { software: true, hardware: false, firstChoice: "software" },
    )
    assert.deepEqual(
        applicantInterest({ interestSoftware: "0", interestHardware: "1" }),
        { software: false, hardware: true, firstChoice: "hardware" },
    )
    assert.deepEqual(
        applicantInterest({ interestSoftware: "1", interestHardware: "2" }),
        { software: true, hardware: true, firstChoice: "software" },
    )
    assert.deepEqual(
        applicantInterest({ interestSoftware: "2", interestHardware: "1" }),
        { software: true, hardware: true, firstChoice: "hardware" },
    )
    // Unranked answers (both "1") have no first choice
    assert.deepEqual(
        applicantInterest({ interestSoftware: "1", interestHardware: "1" }),
        { software: true, hardware: true, firstChoice: null },
    )
    assert.deepEqual(applicantInterest({}), {
        software: false,
        hardware: false,
        firstChoice: null,
    })
    assert.equal(applicantInterest(undefined), null)
})

const SOFTWARE_ONLY = {
    software: true,
    hardware: false,
    firstChoice: "software",
} as const
const HARDWARE_ONLY = {
    software: false,
    hardware: true,
    firstChoice: "hardware",
} as const
const BOTH_SOFTWARE_FIRST = {
    software: true,
    hardware: true,
    firstChoice: "software",
} as const
const BOTH_HARDWARE_FIRST = {
    software: true,
    hardware: true,
    firstChoice: "hardware",
} as const
const BOTH_UNRANKED = {
    software: true,
    hardware: true,
    firstChoice: null,
} as const
const NEITHER = { software: false, hardware: false, firstChoice: null } as const

test("interestTags: both gets the first choice's tag too", () => {
    assert.deepEqual(interestTags(SOFTWARE_ONLY), ["software"])
    assert.deepEqual(interestTags(HARDWARE_ONLY), ["hardware"])
    assert.deepEqual(interestTags(BOTH_SOFTWARE_FIRST), ["software", "both"])
    assert.deepEqual(interestTags(BOTH_HARDWARE_FIRST), ["hardware", "both"])
    assert.deepEqual(interestTags(BOTH_UNRANKED), ["both"])
    assert.deepEqual(interestTags(NEITHER), [])
    assert.deepEqual(interestTags(null), [])
})

test("matchesInterest: software and hardware need it alone or as first choice; both is everyone who chose both", () => {
    assert.equal(matchesInterest(SOFTWARE_ONLY, "software"), true)
    assert.equal(matchesInterest(BOTH_SOFTWARE_FIRST, "software"), true)
    assert.equal(matchesInterest(BOTH_HARDWARE_FIRST, "software"), false)
    assert.equal(matchesInterest(HARDWARE_ONLY, "hardware"), true)
    assert.equal(matchesInterest(BOTH_HARDWARE_FIRST, "hardware"), true)
    assert.equal(matchesInterest(BOTH_SOFTWARE_FIRST, "hardware"), false)
    assert.equal(matchesInterest(BOTH_SOFTWARE_FIRST, "both"), true)
    assert.equal(matchesInterest(BOTH_HARDWARE_FIRST, "both"), true)
    assert.equal(matchesInterest(BOTH_UNRANKED, "both"), true)
    assert.equal(matchesInterest(SOFTWARE_ONLY, "both"), false)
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
    [
        row("sw"),
        row("hw"),
        row("both-sw"),
        row("both-hw"),
        row("none"),
        row("missing"),
    ],
    [
        { userId: "sw", interestSoftware: "1", interestHardware: "0" },
        { userId: "hw", interestSoftware: "0", interestHardware: "1" },
        { userId: "both-sw", interestSoftware: "1", interestHardware: "2" },
        { userId: "both-hw", interestSoftware: "2", interestHardware: "1" },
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
    assert.deepEqual(f("software"), ["sw", "both-sw"])
    assert.deepEqual(f("hardware"), ["hw", "both-hw"])
    assert.deepEqual(f("both"), ["both-sw", "both-hw"])
    assert.equal(f("all").length, 6)
})

test("interestCounts counts each option", () => {
    assert.deepEqual(interestCounts(rows, "all"), {
        all: 6,
        software: 2,
        hardware: 2,
        both: 2,
    })
})

test("interestLabel describes the applicant's choice and first choice", () => {
    assert.equal(
        interestLabel(BOTH_SOFTWARE_FIRST),
        "Software & hardware (software first)",
    )
    assert.equal(
        interestLabel(BOTH_HARDWARE_FIRST),
        "Software & hardware (hardware first)",
    )
    assert.equal(interestLabel(BOTH_UNRANKED), "Software & hardware")
    assert.equal(interestLabel(SOFTWARE_ONLY), "Software")
    assert.equal(interestLabel(HARDWARE_ONLY), "Hardware")
    assert.equal(interestLabel(NEITHER), "Neither")
    assert.equal(interestLabel(null), "—")
})
