import assert from "node:assert/strict"
import { test } from "node:test"
import {
    initials,
    suggestedReimbursement,
    parseReimbursement,
    tagRequest,
    canRemoveReviewer,
    shouldSendDecision,
} from "../util/review-decision"

test("tagRequest sends the tag alone for tags without an amount", () => {
    assert.deepEqual(tagRequest("IN_REVIEW", 99), { tag: "IN_REVIEW" })
    assert.deepEqual(tagRequest("ADMITTED", 99), { tag: "ADMITTED" })
    assert.deepEqual(tagRequest("REJECTED", 5), { tag: "REJECTED" })
})

test("tagRequest sends the amount with ADMITTED_REIMBURSED", () => {
    assert.deepEqual(tagRequest("ADMITTED_REIMBURSED", 150), {
        tag: "ADMITTED_REIMBURSED",
        reimbursementValue: 150,
    })
})

test("parseReimbursement accepts positive dollar amounts within the cap", () => {
    assert.equal(parseReimbursement("150", 150), 150)
    assert.equal(parseReimbursement(" 75 ", 150), 75)
    assert.equal(parseReimbursement("12.5", 150), 12.5)
})

test("parseReimbursement rejects empty, zero, negative and non-numbers", () => {
    assert.equal(parseReimbursement("", 150), null)
    assert.equal(parseReimbursement("0", 150), null)
    assert.equal(parseReimbursement("-5", 150), null)
    assert.equal(parseReimbursement("abc", 150), null)
})

test("canRemoveReviewer only allows reviewers who have not scored", () => {
    assert.equal(canRemoveReviewer(false), true)
    assert.equal(canRemoveReviewer(true), false)
})

test("initials uses first letters of the first two words", () => {
    assert.equal(initials("Marcus Johnson"), "MJ")
    assert.equal(initials("  ada  lovelace king "), "AL")
    assert.equal(initials("Prince"), "P")
    assert.equal(initials(""), "?")
})

test("shouldSendDecision sends only when the tag changed or an amount was typed", () => {
    assert.equal(shouldSendDecision("IN_REVIEW", "IN_REVIEW", ""), false)
    assert.equal(shouldSendDecision("IN_REVIEW", "REJECTED", ""), true)
    assert.equal(
        shouldSendDecision("ADMITTED_REIMBURSED", "ADMITTED_REIMBURSED", ""),
        false,
    )
    assert.equal(
        shouldSendDecision("ADMITTED_REIMBURSED", "ADMITTED_REIMBURSED", "80"),
        true,
    )
    assert.equal(shouldSendDecision("ADMITTED", "ADMITTED", "80"), false)
})

test("a correction only sends reimbursement if the stored amount changed", () => {
    const tag = "ADMITTED_REIMBURSED"
    assert.equal(shouldSendDecision(tag, tag, "80", 80), false)
    assert.equal(shouldSendDecision(tag, tag, "70", 80), true)
    assert.equal(shouldSendDecision(tag, tag, "", 80), true)
    assert.equal(shouldSendDecision(tag, tag, "0", 0), false)
})

test("suggests the published cap only when requested and the field is empty", () => {
    assert.equal(suggestedReimbursement("", true, 250), "250")
    assert.equal(suggestedReimbursement("", false, 250), "")
    assert.equal(suggestedReimbursement("", true, null), "")
    assert.equal(suggestedReimbursement("", true, undefined), "")
    assert.equal(suggestedReimbursement("75", true, 250), "75")
    assert.equal(suggestedReimbursement("400", true, 250), "400")
})

test("requires a verified cap and rejects amounts above it", () => {
    assert.equal(parseReimbursement("101", 100), null)
    assert.equal(parseReimbursement("100", 100), 100)
    assert.equal(parseReimbursement("98.50", 100), 98.5)
    assert.equal(parseReimbursement("50", null), null)
    assert.equal(parseReimbursement("50", undefined), null)
})
