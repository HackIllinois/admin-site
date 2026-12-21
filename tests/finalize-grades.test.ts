import assert from "node:assert/strict"
import { test } from "node:test"
import type { AiGradeRequest, AiGradeResponse } from "../generated"
import {
    AI_GRADE_BATCH,
    finalGradeText,
    finalizeSummary,
    isGradedRow,
    rowsNeedingAiGrade,
    runAiGrading,
} from "../util/finalize-grades"

const review = (total: number | null) => ({
    reviewerId: "r",
    name: null,
    score: null,
    technical: total === null ? null : 3,
    passion: total === null ? null : 3,
    boosters: null,
    total,
})

const response = (graded: number, failed = 0): AiGradeResponse => ({
    graded,
    failed,
    skipped: 0,
    dryRun: false,
    retried: 0,
    gaveUp: 0,
    userIds: [],
})

test("isGradedRow needs a finished rubric review", () => {
    assert.equal(isGradedRow({ reviewers: [] }), false)
    assert.equal(isGradedRow({ reviewers: [review(null)] }), false)
    assert.equal(isGradedRow({ reviewers: [review(null), review(8)] }), true)
})

test("rowsNeedingAiGrade lists graded rows without an AI score", () => {
    assert.deepEqual(
        rowsNeedingAiGrade([
            { userId: "graded-no-ai", reviewers: [review(8)], aiScore: null },
            { userId: "graded-ai", reviewers: [review(8)], aiScore: 4 },
            { userId: "pending", reviewers: [review(null)], aiScore: null },
        ]),
        ["graded-no-ai"],
    )
})

test("runAiGrading sends small batches until nothing is left", async () => {
    const requests: AiGradeRequest[] = []
    const replies = [response(10), response(9, 1), response(0)]
    const progress: number[] = []
    const result = await runAiGrading(
        ["a", "b", "a"],
        async (request) => {
            requests.push(request)
            return replies.shift()!
        },
        (p) => progress.push(p.graded),
    )

    assert.deepEqual(result, { graded: 19, failed: 1 })
    assert.equal(requests.length, 3)
    assert.deepEqual(requests[0], {
        userIds: ["a", "b"],
        limit: AI_GRADE_BATCH,
        dryRun: false,
    })
    assert.deepEqual(progress, [10, 19, 19])
})

test("runAiGrading stops even if the server never runs out of work", async () => {
    let calls = 0
    await runAiGrading(["a"], async () => {
        calls++
        return response(1)
    })
    assert.ok(calls <= 200)
})

test("runAiGrading skips the server when there is nothing to grade", async () => {
    let calls = 0
    const result = await runAiGrading([], async () => {
        calls++
        return response(0)
    })
    assert.equal(calls, 0)
    assert.deepEqual(result, { graded: 0, failed: 0 })
})

test("finalizeSummary reports what was finalized and what was skipped", () => {
    assert.deepEqual(
        finalizeSummary(
            { finalized: ["a", "b"], missingAiScore: [] },
            { graded: 1, failed: 0 },
        ),
        {
            kind: "ok",
            text: "Finalized and locked 2 applications. The AI graded 1 application first.",
        },
    )
    assert.deepEqual(
        finalizeSummary(
            { finalized: ["a"], missingAiScore: ["c"] },
            { graded: 0, failed: 3 },
        ),
        {
            kind: "error",
            text: "Finalized and locked 1 application. 1 application still has no AI score, so it was skipped and stays unlocked.",
        },
    )
})

test("finalGradeText shows 2 decimals or a dash", () => {
    assert.equal(finalGradeText(null), "—")
    assert.equal(finalGradeText(3.5), "3.50")
    assert.equal(finalGradeText(4.7), "4.70")
})
