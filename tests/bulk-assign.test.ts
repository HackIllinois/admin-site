import assert from "node:assert/strict"
import { test } from "node:test"
import type { ApplicantsReviewerAssignRequest } from "../generated"
import type { ApplicantListRow } from "../util/admissions-list"
import {
    bulkAssign,
    bulkAssignSummary,
    bulkReviewerOptions,
    chunk,
    MAX_BULK_ASSIGNMENTS,
    withAssignedReviewer,
    setPageSelection,
} from "../util/bulk-assign"

const text = (e: unknown) => (e instanceof Error ? e.message : String(e))

test("admins can assign selected applications to themselves exactly once, even without STAFF", () => {
    const self = { userId: "me", name: "You" }
    const a = { userId: "ada", name: "Ada" }
    const b = { userId: "bea", name: "Bea" }
    assert.deepEqual(bulkReviewerOptions([b, a], "me"), [self, a, b])
    assert.deepEqual(
        bulkReviewerOptions([b, { userId: "me", name: "Admin" }, a], "me"),
        [self, a, b],
    )
    assert.deepEqual(bulkReviewerOptions([], "me"), [self])
})

test("chunk splits into groups of the given size", () => {
    assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]])
    assert.deepEqual(chunk([], 2), [])
})

test("bulkAssign sends one request and merges the result", async () => {
    const sent: ApplicantsReviewerAssignRequest[] = []
    const result = await bulkAssign(
        ["a", "b", "a", "c"],
        "ada",
        async (request) => {
            sent.push(request)
            return { assigned: ["a"], alreadyAssigned: ["b"], notFound: ["c"] }
        },
        text,
    )
    // Duplicates are dropped before sending
    assert.deepEqual(sent, [{ reviewerId: "ada", userIds: ["a", "b", "c"] }])
    assert.deepEqual(result, {
        assigned: ["a"],
        alreadyAssigned: ["b"],
        notFound: ["c"],
        failed: [],
        error: null,
    })
})

test("bulkAssign splits large selections at the API limit", async () => {
    const ids = Array.from({ length: MAX_BULK_ASSIGNMENTS + 3 }, (_, i) =>
        String(i),
    )
    const sizes: number[] = []
    const result = await bulkAssign(
        ids,
        "ada",
        async ({ userIds }) => {
            sizes.push(userIds.length)
            return { assigned: userIds, alreadyAssigned: [], notFound: [] }
        },
        text,
    )
    assert.deepEqual(sizes, [MAX_BULK_ASSIGNMENTS, 3])
    assert.equal(result.assigned.length, ids.length)
})

test("bulkAssign keeps going after a failed request and reports it", async () => {
    const ids = Array.from({ length: MAX_BULK_ASSIGNMENTS + 2 }, (_, i) =>
        String(i),
    )
    let call = 0
    const result = await bulkAssign(
        ids,
        "ada",
        async ({ userIds }) => {
            if (call++ === 0)
                throw new Error("The reviewer must be a staff member")
            return { assigned: userIds, alreadyAssigned: [], notFound: [] }
        },
        text,
    )
    assert.equal(result.failed.length, MAX_BULK_ASSIGNMENTS)
    assert.deepEqual(result.assigned, [
        String(MAX_BULK_ASSIGNMENTS),
        String(MAX_BULK_ASSIGNMENTS + 1),
    ])
    assert.equal(result.error, "The reviewer must be a staff member")
})

test("bulkAssignSummary describes each outcome", () => {
    const empty = {
        assigned: [],
        alreadyAssigned: [],
        notFound: [],
        failed: [],
        error: null,
    }
    assert.deepEqual(bulkAssignSummary({ ...empty, assigned: ["a"] }, "Ada"), {
        kind: "ok",
        text: "Assigned 1 application to Ada.",
    })
    assert.deepEqual(
        bulkAssignSummary(
            {
                ...empty,
                assigned: ["a", "b"],
                alreadyAssigned: ["c"],
                notFound: ["d"],
                failed: ["e"],
                error: "Boom",
            },
            "Ada",
        ),
        {
            kind: "error",
            text: "Assigned 2 applications to Ada. 1 application already had them. 1 application had no submitted application. 1 application failed (Boom) and is still selected.",
        },
    )
})

function row(userId: string, reviewerIds: string[] = []): ApplicantListRow {
    return {
        userId,
        name: userId,
        email: `${userId}@example.com`,
        school: "UIUC",
        reviewers: reviewerIds.map((reviewerId) => ({
            reviewerId,
            name: reviewerId,
            score: 4,
            technical: null,
            passion: null,
            boosters: null,
            total: null,
        })),
        humanTotal: null,
        referral: {
            referred: false,
            booster: false,
            emailReferrers: [],
            link: null,
        },
        aiScore: null,
        aiGradeFailed: false,
        finalScore: null,
        edited: false,
        tag: "IN_REVIEW",
    }
}

test("withAssignedReviewer adds a pending reviewer only to chosen rows", () => {
    const rows = withAssignedReviewer(
        [row("a"), row("b", ["ada"]), row("c")],
        new Set(["a", "b"]),
        { userId: "ada", name: "Ada" },
    )
    assert.deepEqual(
        rows.map((r) => r.reviewers.map((v) => [v.reviewerId, v.score])),
        [[["ada", null]], [["ada", 4]], []],
    )
})

test("checking a page adds only its 50 rows and unchecking it preserves other pages", () => {
    const page = Array.from({ length: 50 }, (_, i) => String(i))
    const earlier = new Set(["on another page", "4"])
    const selected = setPageSelection(earlier, page, true)
    assert.deepEqual(selected, new Set(["on another page", ...page]))
    assert.deepEqual(
        setPageSelection(selected, page, false),
        new Set(["on another page"]),
    )
    assert.deepEqual(earlier, new Set(["on another page", "4"]))
})
