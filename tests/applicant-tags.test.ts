import assert from "node:assert/strict"
import { test } from "node:test"
import {
    APPLICANT_TAGS,
    TAG_NOTE,
    tagLabel,
    tagStyle,
} from "../util/applicant-tags"

test("APPLICANT_TAGS lists every tag in design order", () => {
    assert.deepEqual(APPLICANT_TAGS, [
        "IN_REVIEW",
        "ADMITTED",
        "ADMITTED_REIMBURSED",
        "WAITLISTED",
        "REJECTED",
    ])
})

test("tagLabel gives the label shown in the design", () => {
    assert.equal(tagLabel("IN_REVIEW"), "In review")
    assert.equal(tagLabel("ADMITTED_REIMBURSED"), "Admitted + reimb.")
    assert.equal(tagLabel("REJECTED"), "Rejected")
})

test("tagStyle gives distinct background, text and border colors per tag", () => {
    const backgrounds = new Set(
        APPLICANT_TAGS.map((t) => tagStyle(t).background),
    )
    assert.equal(backgrounds.size, APPLICANT_TAGS.length)
    assert.deepEqual(tagStyle("ADMITTED"), {
        background: "#E6F6EC",
        color: "#16733F",
        border: "#B8E3C8",
        dot: "#1E9E5A",
    })
})

test("TAG_NOTE says Admitted is only a mark until decisions go out", () => {
    assert.match(TAG_NOTE, /Admitted/)
    assert.match(TAG_NOTE, /marks only/i)
    assert.match(TAG_NOTE, /no email/i)
    assert.match(TAG_NOTE, /decisions go out/i)
})

test("TAG_NOTE tells reviewers to waitlist applicants once reviewed", () => {
    assert.match(TAG_NOTE, /Waitlisted as soon as you finish reviewing/)
})
