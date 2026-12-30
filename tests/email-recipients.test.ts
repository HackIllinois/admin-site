import assert from "node:assert/strict"
import { afterEach, beforeEach, test } from "node:test"
import { client } from "../generated/client.gen"
import type { MailBulkSendResult } from "../generated"
import {
    DEFAULT_APPLICANT_FILTER,
    ADMIN_ONLY_SEND_MESSAGE,
    applicantLabel,
    canSendDecision,
    emailsToCsv,
    emailsToText,
    fetchApplicantEmails,
    groupConfirmation,
    normalizeFilter,
    sendDecisionEmail,
    sendStandardDecisionEmail,
    sendStandardDecisionTest,
    sendToApplicants,
    sendToNewsletter,
    splitValidEmails,
} from "../util/email-recipients"

const originalConfig = client.getConfig()
const originalAlert = globalThis.alert
const message = { subject: "Test subject", body: "<p>Test body</p>" }
const success = { success: true, successCount: 2, failedCount: 0, errors: [] }
let requests: Request[] = []
let subscribers: string[] = []
let applicantEmails: string[] = []
let newsletterStatus = 200
let sendResult: MailBulkSendResult = success
let sendStatus = 200
let decisionCount = 2
const version = "a".repeat(64)

beforeEach(() => {
    requests = []
    subscribers = ["one@example.com", "two@example.com"]
    applicantEmails = []
    newsletterStatus = 200
    sendResult = success
    sendStatus = 200
    decisionCount = 2
    globalThis.alert = () => {}
    client.setConfig({
        baseUrl: "https://email-test.invalid",
        fetch: async (request) => {
            requests.push(request.clone())
            assert.equal(
                new URL(request.url).origin,
                "https://email-test.invalid",
            )
            if (request.method === "GET") {
                assert.ok(
                    new URL(request.url).pathname.startsWith("/newsletter/"),
                )
                return newsletterStatus === 200
                    ? Response.json({ newsletterId: "test-group", subscribers })
                    : Response.json(
                          { message: "Newsletter unavailable" },
                          { status: newsletterStatus },
                      )
            }
            assert.equal(request.method, "POST")
            if (new URL(request.url).pathname === "/registration/recipients/") {
                return Response.json({ emails: applicantEmails })
            }
            if (
                new URL(request.url).pathname ===
                "/admission/decision-email/preview/"
            ) {
                return Response.json({
                    count: decisionCount,
                    invalidCount: 1,
                    version,
                })
            }
            return sendStatus === 200
                ? Response.json(sendResult)
                : Response.json(
                      { error: "Forbidden", message: "Forbidden" },
                      { status: sendStatus },
                  )
        },
    })
})

afterEach(() => {
    client.setConfig(originalConfig)
    if (originalAlert) globalThis.alert = originalAlert
    else Reflect.deleteProperty(globalThis, "alert")
})

const pro = {
    ...DEFAULT_APPLICANT_FILTER,
    track: "pro" as const,
    challenge: "not_finished" as const,
}

test("applicants send fetches the filter right before confirming and posts that list to /mail/send/", async () => {
    applicantEmails = ["a@x.com", "B@x.com", "b@x.com"]
    const result = await sendToApplicants(pro, message, (group) => {
        assert.equal(requests.length, 1, "fetch recipients before confirmation")
        assert.equal(
            groupConfirmation(group),
            "Send this email to 2 recipients in Pro, challenge not finished? This cannot be undone.",
        )
        return true
    })
    assert.deepEqual(result, success)
    assert.deepEqual(
        requests.map((req) => new URL(req.url).pathname),
        ["/registration/recipients/", "/mail/send/"],
    )
    assert.deepEqual(await requests[0].json(), pro)
    assert.deepEqual(await requests[1].json(), {
        ...message,
        emails: ["a@x.com", "b@x.com"],
    })
})

test("applicants send posts only valid emails and reports skipped ones before confirming", async () => {
    applicantEmails = ["a@x.com", "oops", "b@x.com", "bad@"]
    let seenInvalid: string[] = []
    await sendToApplicants(DEFAULT_APPLICANT_FILTER, message, (group) => {
        assert.ok(group.kind === "applicants")
        seenInvalid = group.invalid
        assert.match(groupConfirmation(group), /2 recipients/)
        assert.match(groupConfirmation(group), /Skipping 2 invalid/)
        return true
    })
    assert.deepEqual(seenInvalid, ["oops", "bad@"])
    assert.deepEqual((await requests[1].json()).emails, ["a@x.com", "b@x.com"])
})

test("applicants send with no recipients never confirms or sends", async () => {
    const neverConfirm = () => assert.fail("must not confirm an empty audience")
    await assert.rejects(
        sendToApplicants(pro, message, neverConfirm),
        /No applicants match these filters/,
    )
    applicantEmails = ["oops", "bad@"]
    await assert.rejects(
        sendToApplicants(pro, message, neverConfirm),
        /No applicants with a valid address/,
    )
    assert.ok(
        requests.every(
            (r) => new URL(r.url).pathname === "/registration/recipients/",
        ),
    )
})

test("cancelling an applicants send posts nothing", async () => {
    applicantEmails = ["a@x.com"]
    assert.equal(await sendToApplicants(pro, message, () => false), null)
    assert.equal(requests.length, 1)
})

test("a 403 from the applicants send gives the admin-only message without an alert", async () => {
    applicantEmails = ["a@x.com"]
    sendStatus = 403
    globalThis.alert = () => assert.fail("must not alert")
    await assert.rejects(
        sendToApplicants(pro, message, () => true),
        (err: Error) => err.message === ADMIN_ONLY_SEND_MESSAGE,
    )
})

test("fetchApplicantEmails drops the challenge filter unless the track is Pro", async () => {
    await fetchApplicantEmails({ ...pro, track: "general" })
    assert.deepEqual(await requests[0].json(), {
        ...DEFAULT_APPLICANT_FILTER,
        track: "general",
    })
})

test("normalizeFilter keeps tags in canonical order", () => {
    assert.deepEqual(
        normalizeFilter({
            ...DEFAULT_APPLICANT_FILTER,
            tags: ["REJECTED", "ADMITTED"],
        }).tags,
        ["ADMITTED", "REJECTED"],
    )
})

test("applicantLabel names each filter that is set", () => {
    assert.equal(applicantLabel(DEFAULT_APPLICANT_FILTER), "Applicants")
    assert.equal(applicantLabel(pro), "Pro, challenge not finished")
    assert.equal(
        applicantLabel({
            ...DEFAULT_APPLICANT_FILTER,
            track: "general",
            challenge: "finished",
            tags: ["WAITLISTED", "ADMITTED"],
            attendeesOnly: true,
        }),
        "General, Admitted or Waitlisted, attendees only",
    )
})

test("canSendDecision needs final tags only", () => {
    assert.equal(canSendDecision([]), false)
    assert.equal(canSendDecision(["IN_REVIEW", "ADMITTED"]), false)
    assert.equal(canSendDecision(["ADMITTED", "WAITLISTED"]), true)
})

test("newsletter send confirms fresh subscribers and sends the list identity for server-side delivery", async () => {
    subscribers = [
        " One@example.com ",
        "one@example.com",
        "two@example.com",
        "",
    ]
    const result = await sendToNewsletter("marketing", message, (group) => {
        assert.equal(
            requests.length,
            1,
            "fetch subscribers before confirmation",
        )
        assert.match(
            groupConfirmation(group),
            /2 recipients in Newsletter: marketing/,
        )
        return true
    })
    assert.deepEqual(result, success)
    assert.equal(new URL(requests[0].url).pathname, "/newsletter/marketing/")
    assert.equal(new URL(requests[1].url).pathname, "/mail/send/newsletter/")
    assert.deepEqual(await requests[1].json(), {
        ...message,
        listName: "marketing",
    })
})

test("cancelling a newsletter send posts nothing", async () => {
    assert.equal(
        await sendToNewsletter("marketing", message, () => false),
        null,
    )
    assert.equal(requests.length, 1)
    assert.equal(requests[0].method, "GET")
})

test("empty or missing newsletters never send", async () => {
    await assert.rejects(
        sendToNewsletter("", message, () => true),
        /Select a newsletter list/,
    )
    assert.equal(requests.length, 0)
    subscribers = []
    await assert.rejects(
        sendToNewsletter("empty", message, () => {
            assert.fail("must not confirm an empty audience")
        }),
        /no recipients/,
    )
    newsletterStatus = 404
    await assert.rejects(
        sendToNewsletter("deleted", message, () => true),
        /Newsletter unavailable/,
    )
    assert.ok(requests.every((r) => r.method === "GET"))
})

test("partial send results are returned without retrying successful recipients", async () => {
    sendResult = {
        success: false,
        successCount: 1,
        failedCount: 1,
        errors: ["Delivery failed"],
    }
    assert.deepEqual(
        await sendToNewsletter("marketing", message, () => true),
        sendResult,
    )
    assert.equal(requests.length, 2)
})

test("emailsToText joins with comma or newline", () => {
    assert.equal(
        emailsToText(["a@x.com", "b@x.com"], "comma"),
        "a@x.com, b@x.com",
    )
    assert.equal(
        emailsToText(["a@x.com", "b@x.com"], "newline"),
        "a@x.com\nb@x.com",
    )
})

test("emailsToCsv has a header, one row per email, and quotes unsafe values", () => {
    assert.equal(
        emailsToCsv(["a@x.com", "b@x.com"]),
        "email\r\na@x.com\r\nb@x.com\r\n",
    )
    assert.equal(
        emailsToCsv(['we"ird,@x.com']),
        'email\r\n"we""ird,@x.com"\r\n',
    )
    assert.equal(emailsToCsv([]), "email\r\n")
})

test("splitValidEmails separates malformed addresses, normalizes and dedupes", () => {
    assert.deepEqual(
        splitValidEmails([
            " A@x.com ",
            "a@x.com",
            "b@sub.x.edu",
            "no-at-sign",
            "two words@x.com",
            "a@b",
            "@x.com",
            "a@@x.com",
            "dot..dot@x.com",
            "Bad Address",
            "bad address",
            "",
            "  ",
            "o'brien+tag@x.io",
        ]),
        {
            valid: ["a@x.com", "b@sub.x.edu", "o'brien+tag@x.io"],
            invalid: [
                "no-at-sign",
                "two words@x.com",
                "a@b",
                "@x.com",
                "a@@x.com",
                "dot..dot@x.com",
                "bad address",
            ],
        },
    )
    assert.deepEqual(splitValidEmails([]), { valid: [], invalid: [] })
})

test("decision email confirms the unsent count and sends the exact preview version", async () => {
    const tags = ["ADMITTED", "ADMITTED_REIMBURSED"] as const
    const result = await sendDecisionEmail([...tags], message, (group) => {
        assert.equal(requests.length, 1)
        const text = groupConfirmation(group)
        assert.match(text, /decision email to 2 recipients/i)
        assert.match(text, /Admitted, Admitted \+ reimb\./)
        assert.match(text, /lock/i)
        assert.match(text, /1 invalid address/i)
        return true
    })
    assert.deepEqual(result, success)
    assert.deepEqual(
        requests.map((req) => new URL(req.url).pathname),
        ["/admission/decision-email/preview/", "/admission/decision-email/"],
    )
    assert.deepEqual(await requests[0].json(), { tags })
    assert.deepEqual(await requests[1].json(), { ...message, tags, version })
})

test("canceling a decision leaves only the preview request", async () => {
    assert.equal(
        await sendDecisionEmail(["WAITLISTED"], message, () => false),
        null,
    )
    assert.equal(requests.length, 1)
    assert.equal(
        new URL(requests[0].url).pathname,
        "/admission/decision-email/preview/",
    )
})

test("a decision requires final tags and at least one unsent recipient", async () => {
    const neverConfirm = () => assert.fail("should not confirm")
    await assert.rejects(
        sendDecisionEmail([], message, neverConfirm),
        /decision tag/i,
    )
    await assert.rejects(
        sendDecisionEmail(["IN_REVIEW", "ADMITTED"], message, neverConfirm),
        /decision tag/i,
    )
    assert.equal(requests.length, 0)
    decisionCount = 0
    await assert.rejects(
        sendDecisionEmail(["REJECTED"], message, neverConfirm),
        /no unsent.*1 invalid address/i,
    )
    assert.equal(requests.length, 1)
})

test("an outdated decision preview never falls back to a regular send", async () => {
    sendStatus = 409
    await assert.rejects(sendDecisionEmail(["ADMITTED"], message, () => true))
    assert.deepEqual(
        requests.map((req) => new URL(req.url).pathname),
        ["/admission/decision-email/preview/", "/admission/decision-email/"],
    )
})

const standardPreview = {
    count: 2,
    invalidCount: 1,
    version,
    versions: [
        {
            id: "ADMITTED",
            label: "Admitted",
            count: 2,
            subject: "You're in!",
            html: "<p>Howdy Ada</p>",
        },
    ],
}

test("a standard decision test sends the previewed version to yourself", async () => {
    await sendStandardDecisionTest(["ADMITTED"], standardPreview)
    assert.deepEqual(
        requests.map((req) => new URL(req.url).pathname),
        ["/admission/decision-email/standard/test/"],
    )
    assert.deepEqual(await requests[0].json(), { tags: ["ADMITTED"], version })
})

test("a standard decision test with a failed version is an error", async () => {
    sendResult = {
        success: false,
        successCount: 0,
        failedCount: 1,
        errors: ["Address suppressed"],
    }
    await assert.rejects(
        sendStandardDecisionTest(["ADMITTED"], standardPreview),
        /Address suppressed/,
    )
})

test("a standard decision sends exactly the version that was previewed and tested", async () => {
    const result = await sendStandardDecisionEmail(
        ["ADMITTED"],
        standardPreview,
        (group) => {
            assert.equal(requests.length, 0, "confirm before any request")
            const text = groupConfirmation(group)
            assert.match(text, /decision email to 2 recipients in .*Admitted/i)
            assert.match(text, /1 invalid address/i)
            return true
        },
    )
    assert.deepEqual(result, success)
    assert.deepEqual(
        requests.map((req) => new URL(req.url).pathname),
        ["/admission/decision-email/standard/"],
    )
    assert.deepEqual(await requests[0].json(), { tags: ["ADMITTED"], version })
})

test("a standard decision that is canceled, empty or outdated never sends again", async () => {
    assert.equal(
        await sendStandardDecisionEmail(
            ["ADMITTED"],
            standardPreview,
            () => false,
        ),
        null,
    )
    await assert.rejects(
        sendStandardDecisionEmail(
            ["ADMITTED"],
            { ...standardPreview, count: 0 },
            () => assert.fail("should not confirm"),
        ),
        /no unsent.*1 invalid address/i,
    )
    assert.equal(requests.length, 0)
    sendStatus = 409
    await assert.rejects(
        sendStandardDecisionEmail(["ADMITTED"], standardPreview, () => true),
    )
    assert.equal(requests.length, 1)
})
