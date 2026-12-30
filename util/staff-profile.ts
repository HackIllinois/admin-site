// Pure helpers for the Staff page: turning profiles into form values and back.
import type {
    StaffInfo,
    StaffProfileRequest,
    StaffSelfProfileRequest,
} from "@/generated"

export type StaffTeam = StaffProfileRequest["team"]

// In the order the public team page shows them
export const STAFF_TEAMS: StaffTeam[] = [
    "Co-Directors",
    "Systems",
    "Experience",
    "Design",
    "Marketing",
    "Outreach",
]

// Nearly all staff study here. Spelled like the option in schools.json, which is copied from the registration site.
export const DEFAULT_SCHOOL = "University of Illinois at Urbana - Champaign"

// Sponsors filter by these exact values, so they must match the sponsor site
export const educationOptions = [
    "Undergraduate University (3+ year)",
    "Undergraduate University (2 year - community college or similar)",
    "Graduate University (Masters, Professional, Doctoral, etc)",
    "Other",
]

const GRADUATION_YEARS_AHEAD = 5

export function graduationOptions(year: number, saved = "") {
    const options = Array.from({ length: GRADUATION_YEARS_AHEAD }, (_, i) =>
        ["Spring", "Fall", "Winter"].map((term) => `${term} ${year + i}`),
    ).flat()
    return withSaved(options, saved)
}

/** Keeps a saved value that is no longer offered, so opening a profile never changes it. */
export function withSaved(options: string[], saved: string) {
    return saved && !options.includes(saved) ? [saved, ...options] : options
}

// What past staff have in place of details that were never collected
const PLACEHOLDER = "N/A"

export type StaffForm = Omit<
    Required<StaffProfileRequest>,
    "team" | "resumeId"
> & {
    team: StaffTeam | ""
    resumeId: string
}

export function toStaffForm(
    // Records from before 2027 can lack some fields
    profile: Partial<StaffInfo> = {},
    { clearPlaceholders = false } = {},
): StaffForm {
    const text = (value = "") =>
        clearPlaceholders && value === PLACEHOLDER ? "" : value
    return {
        firstName: text(profile.firstName),
        lastName: text(profile.lastName),
        displayName: text(profile.displayName),
        title: text(profile.title),
        team: profile.team ?? "",
        isLead: Boolean(profile.isLead),
        emoji: text(profile.emoji),
        funFact: text(profile.funFact),
        email: text(profile.email),
        school: text(profile.school) || DEFAULT_SCHOOL,
        major: text(profile.major),
        education: text(profile.education),
        graduate: text(profile.graduate),
        profilePictureId: profile.profilePictureId ?? "",
        resumeId:
            profile.resumeId === PLACEHOLDER ? "" : (profile.resumeId ?? ""),
    }
}

const REQUIRED_FIELDS = [
    ["firstName", "first name"],
    ["lastName", "last name"],
    ["team", "team"],
    ["emoji", "emoji"],
    ["funFact", "fun fact"],
    ["email", "email"],
    ["school", "school"],
    ["major", "major"],
    ["education", "education"],
    ["graduate", "graduation"],
] as const

/** Names of the fields still to fill in. Set self when staff edit their own profile, and picture or resume when a file is chosen or not needed. */
export function missingFields(
    form: StaffForm,
    { self = false, picture = false, resume = false } = {},
) {
    const missing: string[] = REQUIRED_FIELDS.filter(
        // Only admins can choose the team
        ([field]) => !form[field].trim() && !(self && field === "team"),
    ).map(([, label]) => label)
    if (!form.profilePictureId && !picture) missing.push("profile picture")
    if (!form.resumeId && !resume) missing.push("resume")
    return missing
}

export function toAdminRequest(form: StaffForm): StaffProfileRequest {
    return {
        ...toSelfRequest(form),
        // missingFields() reports an empty team before this is sent
        team: form.team as StaffTeam,
        ...(form.title.trim() && { title: form.title.trim() }),
        isLead: form.isLead,
        resumeId: form.resumeId || PLACEHOLDER,
    }
}

export function toSelfRequest(form: StaffForm): StaffSelfProfileRequest {
    return {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        ...(form.displayName.trim() && {
            displayName: form.displayName.trim(),
        }),
        emoji: form.emoji.trim(),
        funFact: form.funFact.trim(),
        email: form.email.trim(),
        school: form.school.trim(),
        major: form.major.trim(),
        education: form.education.trim(),
        graduate: form.graduate.trim(),
        profilePictureId: form.profilePictureId,
        resumeId: form.resumeId,
    }
}

type Titled = Pick<StaffInfo, "team" | "isLead" | "title">

/** The title the public team page and sponsors see, or "" before an admin assigns a team. */
export function staffTitle({ title, team, isLead }: Titled) {
    if (title) return title
    if (!team) return ""
    if (team === "Co-Directors") return "Co-Director"
    return isLead ? `${team} Lead` : team
}

export function staffName({
    displayName,
    firstName,
    lastName,
}: Pick<StaffInfo, "displayName" | "firstName" | "lastName">) {
    return displayName || `${firstName} ${lastName}`
}

/** Staff without a team come first, since an admin still has to assign one. */
export function compareStaff(a: StaffInfo, b: StaffInfo) {
    const rank = ({ team }: StaffInfo) =>
        team ? STAFF_TEAMS.indexOf(team) : -1
    return (
        rank(a) - rank(b) ||
        Number(Boolean(b.isLead)) - Number(Boolean(a.isLead)) ||
        staffName(a).localeCompare(staffName(b), "en", { sensitivity: "base" })
    )
}

const MB = 1024 * 1024

export const UPLOADS = {
    // Any size, since photos are cropped and shrunk before uploading
    picture: { accept: "image/*", maxMegabytes: Infinity },
    // The same limit the upload url enforces
    resume: { accept: "application/pdf", maxMegabytes: 2 },
}
export type UploadKind = keyof typeof UPLOADS

/** Why a file can't be uploaded, or null if it can. */
export function uploadProblem(
    kind: UploadKind,
    file: Pick<File, "type" | "size">,
) {
    const { accept, maxMegabytes } = UPLOADS[kind]
    if (kind === "picture" && !file.type.startsWith("image/"))
        return "Choose an image."
    if (kind === "resume" && file.type !== accept) return "Choose a PDF."
    if (file.size > maxMegabytes * MB)
        return `Choose a file of ${maxMegabytes} MB or less.`
    return null
}

const MAX_PICTURE_PIXELS = 800

/** Width and height to save a square crop at. */
export function pictureSize({
    width,
    height,
}: {
    width: number
    height: number
}) {
    return Math.round(Math.min(width, height, MAX_PICTURE_PIXELS))
}

export function staffPictureUrl(
    id: string | undefined,
    base = process.env.NEXT_PUBLIC_MEDIA_URL ??
        "https://media.hackillinois.org",
) {
    return id ? `${base}/staff-photos/${id}.webp` : undefined
}
