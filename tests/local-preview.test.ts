import assert from "node:assert/strict"
import { test } from "node:test"
import { localPreviewEnabled } from "../util/local-preview"
import { previewReview } from "../util/admissions-preview"
import { gradedBy } from "../util/admissions-list"

test("local preview requires an explicit development-only flag", () => {
    assert.equal(localPreviewEnabled("development", "true"), true)
    assert.equal(localPreviewEnabled("development", undefined), false)
    assert.equal(localPreviewEnabled("production", "true"), false)
    assert.equal(localPreviewEnabled("test", "true"), false)
})

test("preview reviews mark only the signed-in reviewer's own score as Graded", () => {
    const mine = previewReview("preview-001")
    const other = previewReview("preview-003")
    assert.ok(mine && other)
    assert.equal(gradedBy(mine.reviewers, mine.myId), true)
    assert.equal(gradedBy(other.reviewers, other.myId), false)
    assert.equal(previewReview("missing"), null)
})
