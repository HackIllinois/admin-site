import assert from "node:assert/strict"
import { test } from "node:test"
import { centralToIso, isoToCentral } from "../util/rsvp-deadlines"

test("deadlines are edited in Central time and last through the chosen minute", () => {
    assert.equal(centralToIso("2027-01-25T23:59"), "2027-01-26T05:59:59.000Z")
    assert.equal(isoToCentral("2027-01-26T05:59:59.000Z"), "2027-01-25T23:59")
})

test("deadlines follow daylight saving time", () => {
    assert.equal(centralToIso("2027-04-01T12:00"), "2027-04-01T17:00:59.000Z")
    assert.equal(isoToCentral("2027-04-01T17:00:59.000Z"), "2027-04-01T12:00")
})

test("an empty input means no deadline", () => {
    assert.equal(centralToIso(""), null)
    assert.equal(isoToCentral(null), "")
})
