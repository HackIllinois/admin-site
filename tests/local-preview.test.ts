import assert from "node:assert/strict"
import { test } from "node:test"
import { localPreviewEnabled } from "../util/local-preview"

test("local preview requires an explicit development-only flag", () => {
    assert.equal(localPreviewEnabled("development", "true"), true)
    assert.equal(localPreviewEnabled("development", undefined), false)
    assert.equal(localPreviewEnabled("production", "true"), false)
    assert.equal(localPreviewEnabled("test", "true"), false)
})
