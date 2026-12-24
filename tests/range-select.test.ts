import assert from "node:assert/strict"
import { test } from "node:test"
import { selectRange } from "../util/range-select"

const ids = ["a", "b", "c", "d", "e"]
const sorted = (set: Set<string>) => [...set].sort()

test("selectRange checks every row between the anchor and the clicked row", () => {
    assert.deepEqual(sorted(selectRange(new Set(["b"]), ids, "b", "d")), [
        "b",
        "c",
        "d",
    ])
})

test("selectRange works upwards too", () => {
    assert.deepEqual(sorted(selectRange(new Set(["d"]), ids, "d", "a")), [
        "a",
        "b",
        "c",
        "d",
    ])
})

test("selectRange unchecks the range when the clicked row was checked", () => {
    assert.deepEqual(sorted(selectRange(new Set(ids), ids, "a", "c")), [
        "d",
        "e",
    ])
})

test("selectRange keeps rows outside the range as they were", () => {
    assert.deepEqual(sorted(selectRange(new Set(["a", "zz"]), ids, "c", "d")), [
        "a",
        "c",
        "d",
        "zz",
    ])
})

test("selectRange toggles just the clicked row without an anchor on screen", () => {
    assert.deepEqual(sorted(selectRange(new Set(), ids, null, "c")), ["c"])
    assert.deepEqual(sorted(selectRange(new Set(), ids, "gone", "c")), ["c"])
    assert.deepEqual(sorted(selectRange(new Set(["c"]), ids, null, "c")), [])
})
