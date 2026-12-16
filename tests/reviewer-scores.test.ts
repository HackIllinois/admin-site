import assert from "node:assert/strict"
import { test } from "node:test"
import { reviewerZScores } from "../util/admissions/reviewer-scores"

const rating = (
    reviewerId: string,
    technical: number | null,
    passion: number | null,
) => ({ reviewerId, technical, passion })
const first = rating("a", 4, 5)
const second = rating("b", 2, 1)
const history = Array.from({ length: 10 }, (_, i) => ({
    reviewers: i < 5 ? [first, second] : [rating("a", 2, 3), rating("b", 4, 3)],
}))

test("uses each reviewer's own rating sums, without changing their totals or order", () => {
    const rows = history.map(({ reviewers }, i) => ({
        reviewers: reviewers.map((r) => ({
            ...r,
            total: i % 2 ? 15 : 9,
            boosters: { influencer: Boolean(i % 2) },
        })),
    }))
    const before = JSON.stringify(rows)
    const result = reviewerZScores(rows, [first, second])
    assert.equal(result.get("a"), 1)
    assert.equal(result.get("b"), -1)
    assert.equal(JSON.stringify(rows), before)
})

test("requires ten finished reviews per reviewer and both ratings on this application", () => {
    const missing = rating("a", null, 4)
    const invalid = rating("a", 6, 4)
    const legacy = { ...rating("a", null, null), score: 5 }
    const nine = [
        ...history.slice(1),
        { reviewers: [missing, invalid, legacy] },
    ]
    assert.equal(reviewerZScores(nine, [first]).size, 0)
    assert.equal(reviewerZScores(history, [missing, invalid, legacy]).size, 0)
    assert.equal(reviewerZScores(history, [first]).has("b"), false)
})
test("no comparison for identical ratings, even after ten reviews", () => {
    assert.equal(
        reviewerZScores(Array(12).fill({ reviewers: [first] }), [first]).size,
        0,
    )
})
