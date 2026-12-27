import assert from "node:assert/strict"
import test from "node:test"
import type { ApplicantTag } from "../generated"
import {
    canSetTag,
    isTagLocked,
    lockReason,
} from "../util/admissions/tag-rules"
import { APPLICANT_TAGS } from "../util/applicant-tags"

const sent = (tagFinal: boolean) => ({ state: "sent" as const, tagFinal })
const sending = { state: "sending" as const, tagFinal: true }
const unknown = { state: "unknown" as const }

test("staff can only move an applicant from In review to Waitlisted", () => {
    const allowed = APPLICANT_TAGS.flatMap((from) =>
        APPLICANT_TAGS.filter(
            (to) => to !== from && canSetTag(false, from, to),
        ).map((to): [ApplicantTag, ApplicantTag] => [from, to]),
    )
    assert.deepEqual(allowed, [["IN_REVIEW", "WAITLISTED"]])
})

test("staff can go back to the saved tag before saving", () => {
    for (const tag of APPLICANT_TAGS)
        assert.equal(canSetTag(false, tag, tag), true)
})

test("admins can choose any tag", () => {
    for (const from of APPLICANT_TAGS)
        for (const to of APPLICANT_TAGS)
            assert.equal(canSetTag(true, from, to), true)
})

test("the tag locks on a final, in-progress or unknown decision, not on a waitlist email", () => {
    assert.equal(isTagLocked(undefined), false)
    assert.equal(isTagLocked(sent(false)), false)
    for (const lock of [sent(true), sending, unknown])
        assert.equal(isTagLocked(lock), true)
})

test("the lock reason says what is final and who can still change the tag", () => {
    assert.match(lockReason(sent(true), true), /tag and grades are final/)
    assert.match(lockReason(sent(false), true), /You can still change the tag/)
    assert.match(lockReason(sent(false), false), /Only admins can change/)
    assert.match(lockReason(sending, true), /being sent/)
    assert.match(lockReason(unknown, true), /Reload/)
})
