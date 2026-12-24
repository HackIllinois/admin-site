import assert from "node:assert/strict"
import { test } from "node:test"
import { similarAnswers } from "../util/admissions/answer-comparison"

const text =
    "The library team made a calendar of demonstrations so that younger visitors could learn to build their own small wooden bridges during the weekend."
const row = (userId: string, application1?: string, application2?: string) => ({
    userId,
    application1,
    application2,
})

test("compares distinct applicants on the selected prompt, ignoring case and punctuation", () => {
    const rows = [
        row("a", text),
        row("b", text.toUpperCase().replace("TEAM", "TEAM!")),
        row("c", undefined, text),
    ]
    const before = JSON.stringify(rows)
    const { pairs, total } = similarAnswers(rows, "application1")
    assert.equal(total, 1)
    assert.equal(pairs[0].similarity, 1)
    assert.deepEqual([pairs[0].left.userId, pairs[0].right.userId], ["a", "b"])
    assert.equal(similarAnswers(rows, "application2").total, 0)
    assert.equal(similarAnswers([rows[0], rows[0]], "application1").total, 0)
    assert.equal(JSON.stringify(rows), before)
})

test("finds near duplicates and skips empty, short or unrelated answers", () => {
    const rows = [
        row("a", text),
        row("b", text.replace("younger", "adult")),
        row("c", "Thank you"),
        row("d", "Thank you"),
        row("e"),
        row("f", text.split(" ").reverse().join(" ")),
    ]
    const { pairs, total } = similarAnswers(rows, "application1")
    assert.equal(total, 1)
    assert(pairs[0].similarity >= 0.8 && pairs[0].similarity < 1)
})

test("bounds displayed matches while still counting every pair", () => {
    const { pairs, total } = similarAnswers(
        Array.from({ length: 30 }, (_, i) => row(String(i), text)),
        "application1",
    )
    assert.equal(total, 435)
    assert.equal(pairs.length, 100)
})
