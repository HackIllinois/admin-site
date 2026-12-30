import assert from "node:assert/strict"
import { test } from "node:test"
import type { Applicant } from "../generated"
import {
    APPLICANT_TRACKS,
    applicantTrack,
    isBeginner,
    trackLabel,
    trackStyle,
} from "../util/applicant-tracks"
import {
    filterApplicants,
    trackCounts,
    withApplicationDetails,
} from "../util/admissions-list"

test("trackLabel gives the four track names", () => {
    assert.deepEqual(APPLICANT_TRACKS.map(trackLabel), [
        "Beginner",
        "General",
        "Pro Challenge — challenge done",
        "Pro Challenge — test not done",
    ])
})

test("trackStyle gives each track its own color", () => {
    const backgrounds = new Set(
        APPLICANT_TRACKS.map((t) => trackStyle(t).background),
    )
    assert.equal(backgrounds.size, APPLICANT_TRACKS.length)
})

test("isBeginner is true only for zero previous hackathons", () => {
    assert.equal(isBeginner("0"), true)
    assert.equal(isBeginner(" 0 "), true)
    assert.equal(isBeginner("None"), true)
    assert.equal(isBeginner("1"), false)
    assert.equal(isBeginner("4+"), false)
    assert.equal(isBeginner("10"), false)
    assert.equal(isBeginner(""), false)
    assert.equal(isBeginner(undefined), false)
})

test("applicantTrack: Pro by challenge result, else Beginner or General", () => {
    const done = { correctProChallenge: true }
    const notDone = { correctProChallenge: false }
    assert.equal(
        applicantTrack({ pro: true, hackathonsParticipated: "0" }, done),
        "PRO_DONE",
    )
    assert.equal(applicantTrack({ pro: true }, notDone), "PRO_NOT_DONE")
    assert.equal(applicantTrack({ pro: true }, undefined), "PRO_NOT_DONE")
    assert.equal(
        applicantTrack({ pro: false, hackathonsParticipated: "0" }, done),
        "BEGINNER",
    )
    assert.equal(
        applicantTrack({ hackathonsParticipated: "2" }, undefined),
        "GENERAL",
    )
    assert.equal(applicantTrack(undefined, done), null)
})

test("a failed decision lookup leaves Pro completion unknown", () => {
    assert.equal(applicantTrack({ pro: true }, null), null)
    assert.equal(
        applicantTrack({ pro: false, hackathonsParticipated: "0" }, null),
        "BEGINNER",
    )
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

const decision = (userId: string, correctProChallenge: boolean) => ({
    userId,
    status: "TBD" as const,
    admittedPro: false,
    response: "PENDING" as const,
    emailSent: false,
    reimbursementValue: 0,
    correctProChallenge,
    proChallengeScore: 0,
})

const tracked = withApplicationDetails(
    [row("b"), row("g"), row("pd"), row("pn"), row("x")],
    [
        { userId: "b", hackathonsParticipated: "0" },
        { userId: "g", hackathonsParticipated: "3" },
        { userId: "pd", pro: true },
        { userId: "pn", pro: true },
    ],
    [decision("pd", true), decision("pn", false)],
)

test("withApplicationDetails joins registration and decision data by user id", () => {
    assert.deepEqual(
        tracked.map((r) => r.track),
        ["BEGINNER", "GENERAL", "PRO_DONE", "PRO_NOT_DONE", null],
    )
})

test("withApplicationDetails keeps interest when decisions failed to load", () => {
    const rows = withApplicationDetails(
        [row("p"), row("x")],
        [
            {
                userId: "p",
                pro: true,
                interestSoftware: "0",
                interestHardware: "2",
            },
        ],
        null,
    )
    assert.deepEqual(
        rows.map((r) => r.track),
        [null, null],
    )
    assert.deepEqual(
        rows.map((r) => r.interest),
        [{ software: false, hardware: true, firstChoice: "hardware" }, null],
    )
})

test("filterApplicants filters by track, including no track", () => {
    const f = (track: Parameters<typeof filterApplicants>[1]["track"]) =>
        filterApplicants(tracked, {
            query: "",
            reviewer: "all",
            tag: "all",
            track,
        }).map((r) => r.userId)
    assert.deepEqual(f("all"), ["b", "g", "pd", "pn", "x"])
    assert.deepEqual(f("PRO_DONE"), ["pd"])
    assert.deepEqual(f("BEGINNER"), ["b"])
    assert.deepEqual(f("unknown"), ["x"])
})

test("trackCounts counts each track", () => {
    assert.deepEqual(trackCounts(tracked, "all"), {
        all: 5,
        unknown: 1,
        BEGINNER: 1,
        GENERAL: 1,
        PRO_DONE: 1,
        PRO_NOT_DONE: 1,
    })
})
