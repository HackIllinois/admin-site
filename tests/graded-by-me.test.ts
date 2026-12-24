import assert from "node:assert/strict"
import { test } from "node:test"
import type { Applicant } from "../generated"
import { gradedBy } from "../util/admissions-list"

type Reviewer = Applicant["reviewers"][number]

function review(r: Pick<Reviewer, "reviewerId"> & Partial<Reviewer>): Reviewer {
    return {
        name: null,
        score: null,
        technical: null,
        passion: null,
        boosters: null,
        total: null,
        ...r,
    }
}

const rubric = { technical: 3, passion: 4, total: 7 }

test("gradedBy is true when I saved a rubric", () => {
    assert.equal(
        gradedBy([review({ reviewerId: "me", ...rubric })], "me"),
        true,
    )
})

test("gradedBy counts a legacy single score", () => {
    assert.equal(gradedBy([review({ reviewerId: "me", score: 3 })], "me"), true)
})

test("gradedBy is false when I am assigned but have not scored", () => {
    assert.equal(gradedBy([review({ reviewerId: "me" })], "me"), false)
})

test("gradedBy ignores someone else's score", () => {
    assert.equal(
        gradedBy([review({ reviewerId: "other", ...rubric })], "me"),
        false,
    )
})

test("gradedBy stays false when I am assigned and only someone else scored", () => {
    assert.equal(
        gradedBy(
            [
                review({ reviewerId: "me" }),
                review({ reviewerId: "other", ...rubric }),
            ],
            "me",
        ),
        false,
    )
})

test("gradedBy is false without a signed-in user", () => {
    assert.equal(
        gradedBy([review({ reviewerId: "me", ...rubric })], null),
        false,
    )
    assert.equal(gradedBy(undefined, "me"), false)
})
