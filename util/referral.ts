// Referral helpers: the applicant's referral data as adonix computes it, the
// referral source filter of the admissions list, and referral link codes.
import type {
    ApplicantReferral,
    ReferralEmail,
    ReferralLink,
} from "@/generated"

export const NO_REFERRAL: ApplicantReferral = {
    referred: false,
    booster: false,
    emailReferrers: [],
    link: null,
}

// An adonix from before the referral system sends no referral data
export function readReferral(
    referral: ApplicantReferral | null | undefined,
): ApplicantReferral {
    return referral ?? NO_REFERRAL
}

// "all", "any" (referred), "none", "email:<staff id>" or "link:<code>"
export type ReferralSourceFilter = string

export function emailSource(userId: string): ReferralSourceFilter {
    return `email:${userId}`
}

export function linkSource(code: string): ReferralSourceFilter {
    return `link:${code}`
}

export function matchesReferralSource(
    referral: ApplicantReferral | null | undefined,
    source: ReferralSourceFilter,
): boolean {
    const { referred, emailReferrers, link } = readReferral(referral)
    if (source === "all" || source === "") return true
    if (source === "any") return referred
    if (source === "none") return !referred
    if (source.startsWith("email:")) {
        const userId = source.slice("email:".length)
        return emailReferrers.some((r) => r.userId === userId)
    }
    if (source.startsWith("link:")) {
        return link?.code === source.slice("link:".length)
    }
    return true
}

// Options for the filter: the staff members and links that referred at least
// one applicant in the list, by name. The selected source is always an
// option, so a link with no applicants yet can still be shown as selected.
export function referralSourceOptions(
    rows: { referral?: ApplicantReferral | null }[],
    selected: ReferralSourceFilter = "all",
): { value: ReferralSourceFilter; label: string }[] {
    const staff = new Map<string, string>()
    const links = new Map<string, string>()
    for (const row of rows) {
        const { emailReferrers, link } = readReferral(row.referral)
        for (const r of emailReferrers) {
            if (!staff.has(r.userId) || r.name)
                staff.set(r.userId, r.name ?? r.userId)
        }
        if (link) links.set(link.code, link.label)
    }
    const byLabel = (a: [string, string], b: [string, string]) =>
        a[1].localeCompare(b[1])
    if (selected.startsWith("link:")) {
        const code = selected.slice("link:".length)
        if (!links.has(code)) links.set(code, code)
    }
    if (selected.startsWith("email:")) {
        const userId = selected.slice("email:".length)
        if (!staff.has(userId)) staff.set(userId, userId)
    }
    return [
        { value: "all", label: "All referral sources" },
        { value: "any", label: "Referred" },
        { value: "none", label: "Not referred" },
        ...[...links.entries()].sort(byLabel).map(([code, label]) => ({
            value: linkSource(code),
            label: `Link: ${label}`,
        })),
        ...[...staff.entries()].sort(byLabel).map(([userId, name]) => ({
            value: emailSource(userId),
            label: `Staff: ${name}`,
        })),
    ]
}

// One line per source, for the review page
export function referralLines(
    referral: ApplicantReferral | null | undefined,
): string[] {
    const { emailReferrers, link } = readReferral(referral)
    const lines: string[] = []
    if (emailReferrers.length > 0) {
        const names = emailReferrers.map((r) => r.name ?? r.userId)
        lines.push(`Referred by ${names.join(", ")}`)
    }
    if (link) {
        let note = "no booster"
        if (link.givesBooster) note = link.active ? "gives the booster" : "off"
        lines.push(`Came through the link "${link.label}" (${note})`)
    }
    return lines
}

// Why the referral booster is on automatically, or null if it is not
export function autoReferralReason(
    referral: ApplicantReferral | null | undefined,
): string | null {
    const { booster, emailReferrers, link } = readReferral(referral)
    if (!booster) return null
    if (emailReferrers.length > 0) {
        const names = emailReferrers.map((r) => r.name ?? r.userId)
        return `${names.join(", ")} referred them`
    }
    return link
        ? `they came through the link "${link.label}"`
        : "they are referred"
}

export const REFERRAL_SITE_URL = "https://hackillinois.org"

export function referralLinkUrl(code: string): string {
    return `${REFERRAL_SITE_URL}/?ref=${encodeURIComponent(code)}`
}

export const MAX_REFERRAL_CODE_LENGTH = 40

export function normalizeReferralCode(code: string): string {
    return code.trim().toLowerCase()
}

// Same rule as adonix: letters, digits and hyphens, and no hyphen at the ends
export function referralCodeError(code: string): string | null {
    const c = normalizeReferralCode(code)
    if (!c) return "Enter a code."
    if (c.length > MAX_REFERRAL_CODE_LENGTH)
        return `Use at most ${MAX_REFERRAL_CODE_LENGTH} characters.`
    if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(c))
        return "Use letters, digits and hyphens. Start and end with a letter or a digit."
    return null
}

// A code made from the label: "Jane Doe, Instagram" is "jane-doe-instagram"
export function suggestReferralCode(label: string): string {
    return label
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, MAX_REFERRAL_CODE_LENGTH)
        .replace(/-+$/, "")
}

export const REFERRAL_STATUS_LABELS: Record<ReferralEmail["status"], string> = {
    NOT_STARTED: "Not started",
    DRAFT: "Draft",
    SUBMITTED: "Submitted",
}

export function isValidReferralEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

// How many emails each staff member referred, most first
export function referralCountsByStaff(
    referrals: Pick<ReferralEmail, "referrerId" | "referrerName">[],
): { referrerId: string; name: string; count: number }[] {
    const counts = new Map<string, { name: string; count: number }>()
    for (const r of referrals) {
        const entry = counts.get(r.referrerId) ?? {
            name: r.referrerName ?? r.referrerId,
            count: 0,
        }
        entry.count += 1
        counts.set(r.referrerId, entry)
    }
    return [...counts.entries()]
        .map(([referrerId, entry]) => ({ referrerId, ...entry }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

// The admissions list, filtered to the applicants of one referral source
export function admissionsHref(source: ReferralSourceFilter): string {
    return `/admissions?${new URLSearchParams({ referral: source }).toString()}`
}

export type LinkCountKey = keyof ReferralLink["counts"]

export const LINK_COUNT_COLUMNS: { key: LinkCountKey; label: string }[] = [
    { key: "claims", label: "Signed in" },
    { key: "drafts", label: "Drafts" },
    { key: "submitted", label: "Submitted" },
    { key: "admitted", label: "Admitted" },
    { key: "rsvpAccepted", label: "RSVP yes" },
]
