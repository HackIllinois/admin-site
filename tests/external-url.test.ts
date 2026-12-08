import assert from "node:assert/strict"
import { test } from "node:test"
import { externalUrl } from "../util/external-url"

test("externalUrl keeps http(s) links and adds https:// when missing", () => {
    assert.equal(
        externalUrl("https://example.com/me"),
        "https://example.com/me",
    )
    assert.equal(externalUrl("http://example.com"), "http://example.com/")
    assert.equal(
        externalUrl(" github.com/someone "),
        "https://github.com/someone",
    )
})

test("externalUrl rejects empty, non-web and malformed links", () => {
    assert.equal(externalUrl(""), null)
    assert.equal(externalUrl(undefined), null)
    assert.equal(externalUrl("javascript:alert(1)"), null)
    assert.equal(externalUrl("JavaScript:alert(1)"), null)
    assert.equal(externalUrl("data:text/html,hi"), null)
    assert.equal(externalUrl("mailto:me@example.com"), null)
    assert.equal(externalUrl("not a link"), null)
})
