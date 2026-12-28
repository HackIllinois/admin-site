import assert from "node:assert/strict"
import { test } from "node:test"
import {
    assignableReviewers,
    reviewerChoiceLabel,
    reviewerChoices,
    reviewerRows,
} from "../util/review-reviewers"
import type { Applicant } from "../generated"

type Reviewer = Applicant["reviewers"][number]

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

const names = new Map([
    ["a", "Ada"],
    ["b", "Bo"],
])

const admins = [
    {
        userId: "current",
        name: "Current Admin",
        email: "current@example.test",
    },
    {
        userId: "assigned",
        name: "Assigned Admin",
        email: "assigned@example.test",
    },
    {
        userId: "available",
        name: "Available Admin",
        email: "available@example.test",
    },
]

test("reviewerChoices puts the current admin first and keeps everyone else", () => {
    assert.deepEqual(reviewerChoices(admins, "current"), [
        admins[0],
        admins[1],
        admins[2],
    ])
})

test("reviewerChoices adds You when the current admin is missing from staff", () => {
    assert.deepEqual(reviewerChoices([admins[2]], "current"), [
        { userId: "current", name: "You", email: "" },
        admins[2],
    ])
})

test("reviewerChoiceLabel marks the current admin", () => {
    assert.equal(
        reviewerChoiceLabel(admins[0], "current"),
        "Current Admin (you)",
    )
    assert.equal(reviewerChoiceLabel(admins[2], "current"), "Available Admin")
    assert.equal(
        reviewerChoiceLabel(
            { userId: "current", name: "You", email: "" },
            "current",
        ),
        "You",
    )
})

test("assignableReviewers includes the current user and skips assigned staff", () => {
    assert.deepEqual(
        assignableReviewers(admins, new Set(["assigned"]), "current"),
        [admins[0], admins[2]],
    )
})

test("assignableReviewers hides the current user once they are assigned", () => {
    assert.deepEqual(
        assignableReviewers(admins, new Set(["current"]), "current"),
        [admins[1], admins[2]],
    )
})

test("assignableReviewers still offers You when the admin is missing from staff", () => {
    assert.deepEqual(assignableReviewers([admins[2]], new Set(), "current"), [
        { userId: "current", name: "You", email: "" },
        admins[2],
    ])
})

test("assignableReviewers hides You once that missing admin is assigned", () => {
    assert.deepEqual(
        assignableReviewers([admins[2]], new Set(["current"]), "current"),
        [admins[2]],
    )
})

test("reviewerRows marks legacy, rubric and pending reviews", () => {
    const rows = reviewerRows(
        [
            review({ reviewerId: "a", name: null, score: 4 }),
            review({ reviewerId: "b", name: null, score: null }),
            review({
                reviewerId: "c",
                name: "Cy",
                score: null,
                technical: 4,
                passion: 5,
                total: 11,
            }),
        ],
        names,
        "b",
    )
    assert.deepEqual(rows, [
        {
            reviewerId: "a",
            name: "Ada",
            scored: true,
            status: "scored 4/5 (old scale)",
            isMe: false,
        },
        {
            reviewerId: "b",
            name: "Bo",
            scored: false,
            status: "not yet",
            isMe: true,
        },
        {
            reviewerId: "c",
            name: "Cy",
            scored: true,
            status: "scored 11",
            isMe: false,
        },
    ])
})

test("reviewerRows falls back to the id for unknown staff", () => {
    const rows = reviewerRows(
        [review({ reviewerId: "z", name: null, score: null })],
        names,
        "a",
    )
    assert.equal(rows[0].name, "z")
})

test("reviewerRows is empty for a missing list", () => {
    assert.deepEqual(reviewerRows(undefined, names, "a"), [])
})

test("reviewerRows prefers the name from the applicant list", () => {
    const rows = reviewerRows(
        [review({ reviewerId: "a", name: "Ada Lovelace", score: null })],
        names,
        "b",
    )
    assert.equal(rows[0].name, "Ada Lovelace")
})
