import assert from "node:assert/strict"
import { test } from "node:test"
import type { ApplicantsTagUpdateRequest } from "../generated"
import type { ApplicantListRow } from "../util/admissions-list"
import {
    MAX_BULK_TAG_UPDATES,
    bulkTag,
    bulkTagSummary,
    validReimbursement,
    withTag,
} from "../util/bulk-tag"

const errorText = (error: unknown) => String((error as Error).message)
const noSkips = { locked: [], invalidReimbursement: [] }

test("bulkTag sends unique ids in requests of at most the limit", async () => {
    const ids = Array.from(
        { length: MAX_BULK_TAG_UPDATES + 2 },
        (_, i) => `u${i}`,
    )
    const requests: ApplicantsTagUpdateRequest[] = []
    const result = await bulkTag(
        [...ids, "u0"],
        "WAITLISTED",
        undefined,
        async (request) => {
            requests.push(request)
            return { ...noSkips, updated: request.userIds, notFound: [] }
        },
        errorText,
    )

    assert.equal(requests.length, 2)
    assert.equal(requests[0].userIds.length, MAX_BULK_TAG_UPDATES)
    assert.equal(requests[1].userIds.length, 2)
    assert.equal(requests[0].tag, "WAITLISTED")
    assert.equal("reimbursementValue" in requests[0], false)
    assert.equal(result.updated.length, ids.length)
})

test("bulkTag only sends the reimbursement for ADMITTED_REIMBURSED", async () => {
    const requests: ApplicantsTagUpdateRequest[] = []
    const send = async (request: ApplicantsTagUpdateRequest) => {
        requests.push(request)
        return { ...noSkips, updated: request.userIds, notFound: [] }
    }
    await bulkTag(["a"], "ADMITTED_REIMBURSED", 75, send, errorText)
    await bulkTag(["a"], "ADMITTED", 75, send, errorText)

    assert.equal(requests[0].reimbursementValue, 75)
    assert.equal("reimbursementValue" in requests[1], false)
})

test("bulkTag keeps failed ids to retry and reports the first error", async () => {
    const result = await bulkTag(
        ["a", "b"],
        "REJECTED",
        undefined,
        async () => {
            throw new Error("Forbidden")
        },
        errorText,
    )
    assert.deepEqual(result, {
        ...noSkips,
        updated: [],
        notFound: [],
        failed: ["a", "b"],
        error: "Forbidden",
    })
})

test("bulkTag reports locked decisions separately from correctable travel amounts", async () => {
    const result = await bulkTag(
        ["a", "b", "c"],
        "ADMITTED_REIMBURSED",
        90,
        async () => ({
            updated: ["b"],
            locked: ["c"],
            invalidReimbursement: ["a"],
            notFound: [],
        }),
        errorText,
    )
    assert.deepEqual(result.updated, ["b"])
    assert.deepEqual(result.invalidReimbursement, ["a"])
    const summary = bulkTagSummary(result, "ADMITTED_REIMBURSED")
    assert.equal(summary.kind, "error")
    assert.match(summary.text, /locked decisions/)
    assert.match(summary.text, /travel cap/)
})

test("bulkTagSummary describes the result", () => {
    assert.deepEqual(
        bulkTagSummary(
            {
                ...noSkips,
                updated: ["a", "b"],
                notFound: ["c"],
                failed: [],
                error: null,
            },
            "WAITLISTED",
        ),
        {
            kind: "error",
            text: "Tagged 2 applications Waitlisted. 1 application had no submitted application.",
        },
    )
    assert.equal(
        bulkTagSummary(
            {
                ...noSkips,
                updated: [],
                notFound: [],
                failed: ["a"],
                error: "Oops",
            },
            "REJECTED",
        ).kind,
        "error",
    )
})

test("withTag changes only the given rows", () => {
    const rows = [
        { userId: "a", tag: "IN_REVIEW" },
        { userId: "b", tag: "IN_REVIEW" },
    ] as ApplicantListRow[]
    assert.deepEqual(
        withTag(rows, new Set(["b"]), "REJECTED").map((r) => r.tag),
        ["IN_REVIEW", "REJECTED"],
    )
})

test("validReimbursement needs a positive amount only for ADMITTED_REIMBURSED", () => {
    assert.equal(validReimbursement("ADMITTED", undefined), true)
    assert.equal(validReimbursement("ADMITTED_REIMBURSED", undefined), false)
    assert.equal(validReimbursement("ADMITTED_REIMBURSED", 0), false)
    assert.equal(validReimbursement("ADMITTED_REIMBURSED", Number.NaN), false)
    assert.equal(validReimbursement("ADMITTED_REIMBURSED", 50), true)
})
