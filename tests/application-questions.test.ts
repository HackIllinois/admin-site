import assert from "node:assert/strict"
import { test } from "node:test"
import { applicationQuestions } from "../util/admissions/questions"

test("each response has the prompt shown to the applicant", () => {
    const prompts = Object.fromEntries(
        applicationQuestions.map(({ key, title }) => [key, title]),
    )
    assert.deepEqual(Object.keys(prompts).sort(), [
        "application1",
        "application2",
        "application3",
        "applicationOptional",
        "eventSuggestions",
        "firstHackathonReason",
        "hardwareInterest",
    ])
    assert.match(
        prompts.applicationOptional,
        /^If you feel as though .*not be negatively impacted/,
    )
    assert.match(
        prompts.firstHackathonReason,
        /^Why would you like to participate/,
    )
    assert.match(prompts.eventSuggestions, /^What new activities/)
    assert.match(prompts.hardwareInterest, /^What kind of hardware/)
})
