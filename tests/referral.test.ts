import assert from "node:assert/strict"
import { test } from "node:test"
import type { ApplicantReferral } from "../generated"
import {
    NO_REFERRAL,
    admissionsHref,
    autoReferralReason,
    emailSource,
    isValidReferralEmail,
    linkSource,
    matchesReferralSource,
    normalizeReferralCode,
    readReferral,
    referralCodeError,
    referralCountsByStaff,
    referralLines,
    referralLinkUrl,
    referralSourceGroups,
    suggestReferralCode,
} from "../util/referral"

const byStaff: ApplicantReferral = {
    referred: true,
    booster: true,
    emailReferrers: [
        { userId: "s1", name: "Sam Staff" },
        { userId: "s2", name: null },
    ],
    link: null,
}

function byLink(
    link: Partial<NonNullable<ApplicantReferral["link"]>> = {},
): ApplicantReferral {
    const full = {
        code: "jane-doe",
        label: "Jane Doe, Instagram",
        givesBooster: false,
        active: true,
        ...link,
    }
    return {
        referred: true,
        booster: full.givesBooster && full.active,
        emailReferrers: [],
        link: full,
    }
}

test("readReferral treats missing referral data as not referred", () => {
    assert.deepEqual(readReferral(undefined), NO_REFERRAL)
    assert.deepEqual(readReferral(null), NO_REFERRAL)
    assert.equal(readReferral(byStaff), byStaff)
})

test("matchesReferralSource matches each kind of source", () => {
    assert.equal(matchesReferralSource(undefined, "all"), true)
    assert.equal(matchesReferralSource(undefined, "none"), true)
    assert.equal(matchesReferralSource(undefined, "any"), false)
    assert.equal(matchesReferralSource(byStaff, "any"), true)
    assert.equal(matchesReferralSource(byStaff, "none"), false)
    assert.equal(matchesReferralSource(byStaff, emailSource("s2")), true)
    assert.equal(matchesReferralSource(byStaff, emailSource("s3")), false)
    assert.equal(matchesReferralSource(byStaff, linkSource("jane-doe")), false)
    assert.equal(matchesReferralSource(byLink(), linkSource("jane-doe")), true)
    assert.equal(matchesReferralSource(byLink(), linkSource("jane")), false)
    assert.equal(matchesReferralSource(byLink(), emailSource("s1")), false)
})

test("referralSourceGroups puts the sources in sections, with counts", () => {
    const groups = referralSourceGroups([
        { referral: byStaff },
        { referral: byLink() },
        { referral: byLink() },
        { referral: byLink({ code: "abe", label: "Abe", active: false }) },
        { referral: undefined },
    ])
    assert.deepEqual(groups, [
        {
            options: [
                { value: "all", label: "All applicants", count: 5 },
                { value: "any", label: "Referred", count: 4 },
                { value: "none", label: "Not referred", count: 1 },
            ],
        },
        {
            heading: "Links",
            options: [
                {
                    value: "link:abe",
                    label: "Abe",
                    detail: "abe",
                    badge: "Off",
                    count: 1,
                },
                {
                    value: "link:jane-doe",
                    label: "Jane Doe, Instagram",
                    detail: "jane-doe",
                    count: 2,
                },
            ],
        },
        {
            heading: "Staff",
            options: [
                // A staff member with no name shows as their user ID
                { value: "email:s2", label: "s2", count: 1 },
                { value: "email:s1", label: "Sam Staff", count: 1 },
            ],
        },
    ])
})

test("referralSourceGroups shows each known link, also with no applicants", () => {
    const groups = referralSourceGroups([{ referral: byLink() }], "all", [
        { code: "new-link", label: "New Link", active: true },
        // The list of links has the current label and on/off value
        { code: "jane-doe", label: "Jane (renamed)", active: false },
    ])
    assert.deepEqual(groups[1], {
        heading: "Links",
        options: [
            {
                value: "link:jane-doe",
                label: "Jane (renamed)",
                detail: "jane-doe",
                badge: "Off",
                count: 1,
            },
            {
                value: "link:new-link",
                label: "New Link",
                detail: "new-link",
                count: 0,
            },
        ],
    })
    // No staff referral: no Staff section
    assert.equal(groups.length, 2)
})

test("referralSourceGroups keeps a selected source that no row has", () => {
    const values = (selected: string) =>
        referralSourceGroups([], selected).flatMap((group) =>
            group.options.map((option) => option.value),
        )
    assert.deepEqual(values("link:new-link"), [
        "all",
        "any",
        "none",
        "link:new-link",
    ])
    assert.deepEqual(values("email:s9"), ["all", "any", "none", "email:s9"])
    assert.deepEqual(values("all"), ["all", "any", "none"])
})

test("referralLines says who referred the applicant and which link they used", () => {
    assert.deepEqual(referralLines(undefined), [])
    assert.deepEqual(referralLines(byStaff), ["Referred by Sam Staff, s2"])
    assert.deepEqual(referralLines(byLink()), [
        'Came through the link "Jane Doe, Instagram" (no booster)',
    ])
    assert.deepEqual(referralLines(byLink({ givesBooster: true })), [
        'Came through the link "Jane Doe, Instagram" (gives the booster)',
    ])
    assert.deepEqual(
        referralLines(byLink({ givesBooster: true, active: false })),
        ['Came through the link "Jane Doe, Instagram" (off)'],
    )
    assert.equal(referralLines({ ...byStaff, link: byLink().link }).length, 2)
})

test("autoReferralReason explains an automatic booster, and is null without one", () => {
    assert.equal(autoReferralReason(undefined), null)
    assert.equal(autoReferralReason(byLink()), null)
    assert.equal(
        autoReferralReason(byLink({ givesBooster: true, active: false })),
        null,
    )
    assert.equal(autoReferralReason(byStaff), "Sam Staff, s2 referred them")
    assert.equal(
        autoReferralReason(byLink({ givesBooster: true })),
        'they came through the link "Jane Doe, Instagram"',
    )
})

test("referral link codes follow the backend rule", () => {
    assert.equal(normalizeReferralCode("  Jane-Doe "), "jane-doe")
    assert.equal(referralCodeError("Jane-Doe"), null)
    assert.equal(referralCodeError("a"), null)
    assert.equal(referralCodeError("2027"), null)
    assert.notEqual(referralCodeError(""), null)
    assert.notEqual(referralCodeError("-jane"), null)
    assert.notEqual(referralCodeError("jane-"), null)
    assert.notEqual(referralCodeError("jane doe"), null)
    assert.notEqual(referralCodeError("jane/doe"), null)
    assert.equal(referralCodeError("j".repeat(40)), null)
    assert.notEqual(referralCodeError("j".repeat(41)), null)
})

test("suggestReferralCode makes a valid code from a label", () => {
    assert.equal(
        suggestReferralCode("Jane Doe, Instagram"),
        "jane-doe-instagram",
    )
    assert.equal(suggestReferralCode("  Zoë & Co.  "), "zoe-co")
    assert.equal(suggestReferralCode("!!!"), "")
    const long = suggestReferralCode("word ".repeat(20))
    assert.ok(long.length <= 40)
    assert.equal(referralCodeError(long), null)
})

test("referralLinkUrl and admissionsHref build the links", () => {
    assert.equal(
        referralLinkUrl("jane-doe"),
        "https://hackillinois.org/?ref=jane-doe",
    )
    assert.equal(
        admissionsHref(linkSource("jane-doe")),
        "/admissions?referral=link%3Ajane-doe",
    )
    // The admissions page reads the source back from the URL
    assert.equal(
        new URLSearchParams(
            admissionsHref(emailSource("s1")).split("?")[1],
        ).get("referral"),
        "email:s1",
    )
})

test("isValidReferralEmail needs a full address", () => {
    assert.equal(isValidReferralEmail(" ada@example.org "), true)
    assert.equal(isValidReferralEmail("ada@example"), false)
    assert.equal(isValidReferralEmail("ada example@x.org"), false)
    assert.equal(isValidReferralEmail(""), false)
})

test("referralCountsByStaff counts per staff member, most first", () => {
    assert.deepEqual(
        referralCountsByStaff([
            { referrerId: "s1", referrerName: "Sam Staff" },
            { referrerId: "s2", referrerName: null },
            { referrerId: "s2", referrerName: null },
            { referrerId: "s3", referrerName: "Avery Admin" },
        ]),
        [
            { referrerId: "s2", name: "s2", count: 2 },
            { referrerId: "s3", name: "Avery Admin", count: 1 },
            { referrerId: "s1", name: "Sam Staff", count: 1 },
        ],
    )
})

test("a reviewer filter keeps all selected referral sources with zero matches", () => {
    const groups = referralSourceGroups(
        [],
        ["link:one", "email:two", "link:three"],
    )
    assert.deepEqual(
        groups
            .slice(1)
            .flatMap((group) =>
                group.options.map(({ value, count }) => [value, count]),
            ),
        [
            ["link:one", 0],
            ["link:three", 0],
            ["email:two", 0],
        ],
    )
})
