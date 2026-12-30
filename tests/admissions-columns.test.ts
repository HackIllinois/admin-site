import assert from "node:assert/strict"
import { test } from "node:test"
import {
    MAX_TABLE_COLUMNS,
    availableColumns,
    columnLabel,
    defaultColumns,
    gridTemplate,
    readSavedColumns,
    setColumn,
    shownColumns,
} from "../util/admissions-columns"

test("admins can show the AI score and final grade; staff cannot", () => {
    assert.ok(availableColumns(true).includes("aiScore"))
    assert.ok(availableColumns(true).includes("finalGrade"))
    assert.ok(!availableColumns(false).includes("aiScore"))
    assert.ok(!availableColumns(false).includes("finalGrade"))
    for (const isAdmin of [true, false]) {
        assert.ok(availableColumns(isAdmin).includes("interest"))
    }
})

test("the defaults fill every slot with distinct, available columns including interest", () => {
    for (const isAdmin of [true, false]) {
        const columns = defaultColumns(isAdmin)
        assert.equal(columns.length, MAX_TABLE_COLUMNS)
        assert.equal(new Set(columns).size, columns.length)
        assert.ok(columns.includes("interest"))
        for (const key of shownColumns(columns)) {
            assert.ok(availableColumns(isAdmin).includes(key))
        }
    }
})

test("there are at most 6 chosen columns next to the applicant", () => {
    assert.equal(MAX_TABLE_COLUMNS, 6)
})

test("setColumn changes one slot and swaps when the column is already shown", () => {
    const columns = defaultColumns(true)
    const replaced = setColumn(columns, 0, "school")
    assert.equal(replaced[0], "school")
    assert.deepEqual(replaced.slice(1), columns.slice(1))

    // Picking a column shown in another slot moves it there and swaps
    const swapped = setColumn(columns, 0, columns[2])
    assert.equal(swapped[0], columns[2])
    assert.equal(swapped[2], columns[0])
    assert.equal(swapped.length, MAX_TABLE_COLUMNS)

    const hidden = setColumn(columns, 1, null)
    assert.equal(hidden[1], null)
    assert.deepEqual(shownColumns(hidden), [columns[0], ...columns.slice(2)])
    // The input is not changed
    assert.deepEqual(columns, defaultColumns(true))
})

test("readSavedColumns keeps a valid saved choice and falls back to the defaults", () => {
    const saved = ["tag", null, "interest", "school", null, null]
    assert.deepEqual(readSavedColumns(JSON.stringify(saved), false), saved)

    for (const bad of [
        null,
        "",
        "not json",
        "{}",
        JSON.stringify(["tag", "nope", null, null, null, null]),
        JSON.stringify(["tag", "tag", null, null, null, null]),
        JSON.stringify(["tag"]),
    ]) {
        assert.deepEqual(readSavedColumns(bad, false), defaultColumns(false))
    }
    // A staff member's saved admin-only column falls back too
    assert.deepEqual(
        readSavedColumns(
            JSON.stringify(["aiScore", null, null, null, null, null]),
            false,
        ),
        defaultColumns(false),
    )
})

test("gridTemplate has one track per shown column, plus the checkbox", () => {
    const template = gridTemplate(["tag", "interest"], false)
    assert.equal(template.split(/\s+(?![^(]*\))/).length, 3)
    assert.ok(gridTemplate(["tag"], true).startsWith("20px "))
})

test("columnLabel shows the reviewer's own score to staff", () => {
    assert.equal(columnLabel("human", true), "Human average")
    assert.equal(columnLabel("human", false), "Your score")
    assert.equal(columnLabel("interest", true), "Interest")
})
