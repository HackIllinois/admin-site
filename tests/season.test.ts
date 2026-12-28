import assert from "node:assert/strict"
import { test } from "node:test"
import { currentSeasonStart, isCurrentSeasonEvent } from "../util/season"

const seconds = (date: Date) => date.getTime() / 1000

test("currentSeasonStart is this September 1 from September on", () => {
    assert.equal(
        currentSeasonStart(new Date(2026, 11, 6)),
        seconds(new Date(2026, 8, 1)),
    )
    assert.equal(
        currentSeasonStart(new Date(2026, 8, 1)),
        seconds(new Date(2026, 8, 1)),
    )
})

test("currentSeasonStart is last September 1 during the hackathon", () => {
    assert.equal(
        currentSeasonStart(new Date(2027, 1, 28)),
        seconds(new Date(2026, 8, 1)),
    )
})

test("isCurrentSeasonEvent drops events from past hackathons", () => {
    const now = new Date(2026, 11, 6)
    const at = (date: Date) => ({ startTime: seconds(date) })

    assert.equal(isCurrentSeasonEvent(at(new Date(2026, 1, 27)), now), false)
    assert.equal(isCurrentSeasonEvent(at(new Date(2026, 7, 31)), now), false)
    assert.equal(isCurrentSeasonEvent(at(new Date(2026, 9, 15)), now), true)
    assert.equal(isCurrentSeasonEvent(at(new Date(2027, 1, 27)), now), true)
})
