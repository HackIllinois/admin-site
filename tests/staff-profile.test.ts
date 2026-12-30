import assert from "node:assert/strict"
import { test } from "node:test"
import type { StaffInfo } from "../generated"
import {
    DEFAULT_SCHOOL,
    compareStaff,
    educationOptions,
    graduationOptions,
    missingFields,
    pictureSize,
    staffPictureUrl,
    staffTitle,
    toAdminRequest,
    toSelfRequest,
    toStaffForm,
    uploadProblem,
} from "../util/staff-profile"
import schools from "../util/schools.json"
import { accessibleRoutes } from "../util/routes"

const ADA: StaffInfo = {
    userId: "google1",
    year: 2027,
    firstName: "Ada",
    lastName: "Lovelace",
    team: "Systems",
    isLead: true,
    emoji: "🧮",
    funFact: "First programmer",
    email: "ada@example.com",
    school: "University of Illinois Urbana-Champaign",
    major: "Computer Science",
    education: educationOptions[0],
    graduate: "Spring 2028",
    profilePictureId: "picture",
    resumeId: "resume",
}
const { userId: _userId, year: _year, ...ADA_REQUEST } = ADA
const { team: _team, isLead: _isLead, ...ADA_SELF_REQUEST } = ADA_REQUEST

test("a loaded profile is sent back unchanged", () => {
    assert.deepEqual(toAdminRequest(toStaffForm(ADA)), ADA_REQUEST)
    const named = { ...ADA, displayName: "Ada L.", title: "Director" }
    assert.deepEqual(toAdminRequest(toStaffForm(named)), {
        ...ADA_REQUEST,
        displayName: "Ada L.",
        title: "Director",
    })
})

test("staff never send the fields only admins control", () => {
    const form = toStaffForm({ ...ADA, title: "Director" })
    assert.deepEqual(toSelfRequest(form), ADA_SELF_REQUEST)
})

test("only admins are asked for a team", () => {
    const form = toStaffForm({ ...ADA, team: undefined })
    assert.deepEqual(missingFields(form), ["team"])
    assert.deepEqual(missingFields(form, { self: true }), [])
    assert.equal(staffTitle({ ...ADA, team: undefined }), "")
})

test("text is trimmed, and blank optional names are left out", () => {
    const form = { ...toStaffForm(ADA), firstName: " Ada ", displayName: "  " }
    assert.deepEqual(toAdminRequest(form), ADA_REQUEST)
})

test("a new profile lists everything that is missing", () => {
    assert.deepEqual(missingFields(toStaffForm()), [
        "first name",
        "last name",
        "team",
        "emoji",
        "fun fact",
        "email",
        "major",
        "education",
        "graduation",
        "profile picture",
        "resume",
    ])
    assert.deepEqual(missingFields(toStaffForm(ADA)), [])
})

test("a chosen file counts before it is uploaded", () => {
    const form = { ...toStaffForm(ADA), profilePictureId: "", resumeId: "" }
    assert.deepEqual(missingFields(form), ["profile picture", "resume"])
    assert.deepEqual(missingFields(form, { picture: true, resume: true }), [])
})

test("only past staff can go without a resume", () => {
    const form = { ...toStaffForm(ADA), resumeId: "" }
    assert.deepEqual(missingFields(form, { resume: true }), [])
    assert.equal(toAdminRequest(form).resumeId, "N/A")
    assert.equal(toStaffForm({ ...ADA, resumeId: "N/A" }).resumeId, "")
})

test("staff have to replace imported N/A details with their own", () => {
    const imported = { ...ADA, school: "N/A", email: "N/A" }
    assert.equal(toStaffForm(imported).school, "N/A")
    assert.equal(
        toStaffForm(imported, { clearPlaceholders: true }).school,
        DEFAULT_SCHOOL,
    )
    assert.deepEqual(
        missingFields(toStaffForm(imported, { clearPlaceholders: true })),
        ["email"],
    )
})

test("records from before the new fields existed can still be opened", () => {
    const { team: _t, isLead: _l, emoji: _e, ...old } = ADA
    const form = toStaffForm(old)
    assert.equal(form.team, "")
    assert.equal(form.isLead, false)
    assert.deepEqual(missingFields(form), ["team", "emoji"])
})

test("titles match the ones the public team page shows", () => {
    assert.equal(staffTitle(ADA), "Systems Lead")
    assert.equal(staffTitle({ ...ADA, isLead: false }), "Systems")
    assert.equal(staffTitle({ ...ADA, team: "Co-Directors" }), "Co-Director")
    assert.equal(staffTitle({ ...ADA, title: "API Lead" }), "API Lead")
})

test("staff are sorted by team, leads first, then name", () => {
    const person = (firstName: string, changes: Partial<StaffInfo>) => ({
        ...ADA,
        firstName,
        isLead: false,
        ...changes,
    })
    const sorted = [
        person("Olive", { team: "Outreach" }),
        person("bob", {}),
        person("Al", {}),
        person("Zed", { isLead: true }),
        person("Cody", { team: "Co-Directors" }),
        person("Nia", { team: undefined }),
    ].sort(compareStaff)
    assert.deepEqual(
        sorted.map((s) => s.firstName),
        ["Nia", "Cody", "Zed", "Al", "bob", "Olive"],
    )
})

test("graduation options start at the season and keep an older saved value", () => {
    const options = graduationOptions(2027)
    assert.deepEqual(options.slice(0, 4), [
        "Spring 2027",
        "Fall 2027",
        "Winter 2027",
        "Spring 2028",
    ])
    assert(!options.includes("Fall 2024"))
    assert(graduationOptions(2027, "Fall 2024").includes("Fall 2024"))
    assert.equal(
        graduationOptions(2027, "Fall 2027").length,
        options.length,
        "a listed value is not repeated",
    )
})

test("files that can't be used are caught before uploading", () => {
    const MB = 1024 * 1024
    const problem = uploadProblem
    assert.equal(problem("resume", { type: "application/pdf", size: MB }), null)
    assert.match(problem("resume", { type: "text/plain", size: 1 })!, /PDF/)
    assert.match(
        problem("resume", { type: "application/pdf", size: 2 * MB + 1 })!,
        /2 MB/,
    )
    // Photos are shrunk before uploading, so big ones are fine
    assert.equal(problem("picture", { type: "image/jpeg", size: 9 * MB }), null)
    assert.match(problem("picture", { type: "text/plain", size: 1 })!, /image/)
})

test("pictures are shrunk to the size limit but never enlarged", () => {
    assert.equal(pictureSize({ width: 3000, height: 3000 }), 800)
    assert.equal(pictureSize({ width: 300, height: 300 }), 300)
})

test("school starts as UIUC, spelled like the registration option", () => {
    assert(schools.includes(DEFAULT_SCHOOL))
    assert.equal(toStaffForm().school, DEFAULT_SCHOOL)
    assert.equal(toStaffForm({ ...ADA, school: "Purdue" }).school, "Purdue")
})

test("picture urls are built from the id", () => {
    assert.equal(staffPictureUrl(""), undefined)
    assert.equal(
        staffPictureUrl("abc", "https://media.hackillinois.org"),
        "https://media.hackillinois.org/staff-photos/abc.webp",
    )
})

test("the Staff page is shown to staff and admins only", () => {
    const visible = (role: "USER" | "STAFF" | "ADMIN") =>
        accessibleRoutes([role]).some(({ path }) => path === "/staff")
    assert.equal(visible("USER"), false)
    assert.equal(visible("STAFF"), true)
    assert.equal(visible("ADMIN"), true)
})
