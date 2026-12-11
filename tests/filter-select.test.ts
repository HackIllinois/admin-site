import assert from "node:assert/strict"
import { test } from "node:test"
import {
    findFilterOption,
    moveFilterOption,
    searchFilterGroups,
    type FilterGroup,
} from "../util/filter-select"

const groups: FilterGroup[] = [
    {
        options: [
            { value: "all", label: "All applicants", count: 10 },
            { value: "none", label: "Not referred", count: 6 },
        ],
    },
    {
        heading: "Links",
        options: [
            { value: "link:jane-doe", label: "Jane Doe", detail: "jane-doe" },
            { value: "link:ig-2", label: "Sample Creator", detail: "ig-2" },
        ],
    },
    { heading: "Staff", options: [{ value: "email:s1", label: "Sam Staff" }] },
    { heading: "Empty", options: [] },
]

const values = (found: FilterGroup[]) =>
    found.map((group) => group.options.map((option) => option.value))

test("searchFilterGroups matches the label and the detail, in any letter case", () => {
    assert.deepEqual(values(searchFilterGroups(groups, "  SAM ")), [
        ["link:ig-2"],
        ["email:s1"],
    ])
    assert.deepEqual(values(searchFilterGroups(groups, "ig-2")), [
        ["link:ig-2"],
    ])
    assert.deepEqual(searchFilterGroups(groups, "ig-2")[0].heading, "Links")
    assert.deepEqual(searchFilterGroups(groups, "zzz"), [])
})

test("searchFilterGroups with no text gives each group that has options", () => {
    assert.deepEqual(values(searchFilterGroups(groups, " ")), [
        ["all", "none"],
        ["link:jane-doe", "link:ig-2"],
        ["email:s1"],
    ])
})

test("findFilterOption finds an option in any group", () => {
    assert.equal(findFilterOption(groups, "email:s1")?.label, "Sam Staff")
    assert.equal(findFilterOption(groups, "link:other"), undefined)
})

test("moveFilterOption moves through the groups and stops at the ends", () => {
    assert.equal(moveFilterOption(groups, "none", 1), "link:jane-doe")
    assert.equal(moveFilterOption(groups, "link:jane-doe", -1), "none")
    assert.equal(moveFilterOption(groups, "email:s1", 1), "email:s1")
    assert.equal(moveFilterOption(groups, "all", -1), "all")
    // No current option, or one that the search removed
    assert.equal(moveFilterOption(groups, null, 1), "all")
    assert.equal(moveFilterOption(groups, null, -1), "email:s1")
    assert.equal(moveFilterOption(groups, "gone", 1), "all")
    assert.equal(moveFilterOption([], null, 1), null)
})
