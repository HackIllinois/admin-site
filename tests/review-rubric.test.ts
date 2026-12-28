import assert from "node:assert/strict"
import { test } from "node:test"
import {
    boosterCheckState,
    boosterPointsLabel,
    formatHumanTotal,
    hasFourPlusHackathons,
    isScoredReview,
    NO_BOOSTERS,
    readRubric,
    reviewStatus,
    RUBRIC_MAX_TOTAL,
    rubricTotal,
} from "../util/review-rubric"

const ALL = {
    projects: true,
    bigCompany: true,
    influencer: true,
    hackathonWinner: true,
    referral: true,
}

// Expected totals are the ones in adonix's own tests for PR #419 and #421
test("rubricTotal matches the backend", () => {
    assert.equal(rubricTotal(5, 5, ALL, false), 16)
    assert.equal(
        rubricTotal(1, 1, { ...NO_BOOSTERS, referral: true }, false),
        3,
    )
    assert.equal(
        rubricTotal(3, 4, { ...NO_BOOSTERS, projects: true }, false),
        8,
    )
    assert.equal(
        rubricTotal(2, 2, { ...NO_BOOSTERS, influencer: true }, false),
        6,
    )
    assert.equal(RUBRIC_MAX_TOTAL, 16)
})

test("the hackathon booster counts once, from 4+ hackathons or a win", () => {
    assert.equal(rubricTotal(3, 3, NO_BOOSTERS, true), 7)
    assert.equal(
        rubricTotal(3, 3, { ...NO_BOOSTERS, hackathonWinner: true }, false),
        7,
    )
    assert.equal(
        rubricTotal(3, 3, { ...NO_BOOSTERS, hackathonWinner: true }, true),
        7,
    )
    // Checking or unchecking a win does not change the total once 4+ is on
    assert.equal(
        rubricTotal(5, 4, { ...NO_BOOSTERS, hackathonWinner: true }, true),
        rubricTotal(5, 4, NO_BOOSTERS, true),
    )
})

test("the winner row says already counted when the hackathon booster is already on", () => {
    assert.equal(
        boosterPointsLabel("hackathonWinner", 1, true),
        "already counted",
    )
    assert.equal(boosterPointsLabel("hackathonWinner", 1, false), "+1")
    assert.equal(boosterPointsLabel("projects", 1, true), "+1")
    assert.equal(boosterPointsLabel("influencer", 2, true), "+2")
})

test("the referral booster counts once, automatic or from the checkmark", () => {
    assert.equal(rubricTotal(3, 3, NO_BOOSTERS, false, true), 7)
    assert.equal(
        rubricTotal(3, 3, { ...NO_BOOSTERS, referral: true }, false, true),
        7,
    )
    assert.equal(rubricTotal(3, 3, NO_BOOSTERS, false, false), 6)
    assert.equal(rubricTotal(5, 5, ALL, true, true), 16)
})

test("readRubric reads the automatic referral booster and uses it for a missing total", () => {
    const rubric = readRubric({
        technical: 3,
        passion: 3,
        boosters: {
            ...NO_BOOSTERS,
            autoReferral: true,
            fourPlusHackathons: false,
            hackathons: false,
        },
    })
    assert.equal(rubric.boosters?.autoReferral, true)
    assert.equal(rubric.boosters?.referral, false)
    assert.equal(rubric.total, 7)
})

test("the referral checkmark shows as on and locked when the booster is automatic", () => {
    assert.deepEqual(boosterCheckState("referral", NO_BOOSTERS, true), {
        checked: true,
        locked: true,
    })
    // Not automatic: the reviewer's own choice, and they can change it
    assert.deepEqual(boosterCheckState("referral", NO_BOOSTERS, false), {
        checked: false,
        locked: false,
    })
    assert.deepEqual(
        boosterCheckState(
            "referral",
            { ...NO_BOOSTERS, referral: true },
            false,
        ),
        { checked: true, locked: false },
    )
    // The other checkmarks do not change
    assert.deepEqual(boosterCheckState("projects", NO_BOOSTERS, true), {
        checked: false,
        locked: false,
    })
    assert.deepEqual(boosterCheckState("projects", ALL, true), {
        checked: true,
        locked: false,
    })
})

test("hasFourPlusHackathons reads the leading number like the backend", () => {
    assert.equal(hasFourPlusHackathons("4+"), true)
    assert.equal(hasFourPlusHackathons("10"), true)
    assert.equal(hasFourPlusHackathons("2-3"), false)
    assert.equal(hasFourPlusHackathons("None"), false)
    assert.equal(hasFourPlusHackathons(undefined), false)
})

test("readRubric handles rubric, legacy and pending reviews", () => {
    const rubric = readRubric({
        score: null,
        technical: 3,
        passion: 4,
        boosters: {
            ...NO_BOOSTERS,
            projects: true,
            autoReferral: false,
            fourPlusHackathons: false,
            hackathons: false,
        },
        total: 8,
    })
    assert.equal(rubric.total, 8)
    assert.equal(rubric.boosters?.projects, true)

    assert.deepEqual(readRubric({ score: 4 }), {
        score: 4,
        technical: null,
        passion: null,
        boosters: null,
        total: null,
    })
    assert.equal(readRubric(undefined).total, null)
})

test("readRubric treats a missing referral as false and fills a missing total", () => {
    const rubric = readRubric({
        technical: 3,
        passion: 4,
        boosters: {
            projects: true,
            bigCompany: false,
            influencer: false,
            hackathonWinner: false,
            fourPlusHackathons: false,
            hackathons: false,
        } as never,
    })
    assert.equal(rubric.boosters?.referral, false)
    // Responses from before the referral system have no autoReferral either
    assert.equal(rubric.boosters?.autoReferral, false)
    assert.equal(rubric.total, 8)
})

test("isScoredReview and reviewStatus", () => {
    assert.equal(isScoredReview({ score: null }), false)
    assert.equal(isScoredReview({ score: 3 }), true)
    assert.equal(isScoredReview({ technical: 2, passion: 5, total: 7 }), true)
    assert.equal(isScoredReview({ technical: 2, passion: null }), false)
    assert.equal(
        reviewStatus({ technical: 2, passion: 5, total: 7 }),
        "scored 7",
    )
    assert.equal(reviewStatus({ score: 3 }), "scored 3/5 (old scale)")
    assert.equal(reviewStatus({}), "not yet")
})

test("formatHumanTotal shows one decimal for averages", () => {
    assert.equal(formatHumanTotal(10.5), "10.5")
    assert.equal(formatHumanTotal(11), "11")
    assert.equal(formatHumanTotal(32 / 3), "10.7")
    assert.equal(formatHumanTotal(null), "—")
    assert.equal(formatHumanTotal(undefined), "—")
})
