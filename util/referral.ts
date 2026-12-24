// Referral helpers: the applicant's referral data as adonix computes it, the
// referral source filter of the admissions list, and referral link codes.
import type {
    ApplicantReferral,
    ReferralEmail,
    ReferralLink,
} from "@/generated"
import type { FilterGroup } from "./filter-select"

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

// A referral link as the filter needs it. The Links tab has all of them; the
// applicant rows have only the links that an applicant came through.
export type ReferralLinkSummary = {
    code: string
    label: string
    active: boolean
}

// The choices for the referral filter, in sections, each with the number of
// rows it gives:
// - all, referred, not referred
// - Links: each link in `allLinks` and in the rows, so a link shows before
//   its first applicant arrives
// - Staff: each staff member who referred an applicant in the rows
// Selected sources stay available even when the reviewer filter hides their rows.
export function referralSourceGroups(
    rows: { referral?: ApplicantReferral | null }[],
    selected: ReferralSourceFilter | ReferralSourceFilter[] = [],
    allLinks: ReferralLinkSummary[] = [],
): FilterGroup[] {
    const staff = new Map<string, { name: string; count: number }>()
    const links = new Map<
        string,
        { label: string; active: boolean; count: number }
    >()
    for (const link of allLinks) {
        links.set(link.code, {
            label: link.label,
            active: link.active,
            count: 0,
        })
    }
    let referred = 0
    for (const row of rows) {
        const referral = readReferral(row.referral)
        if (referral.referred) referred += 1
        for (const r of referral.emailReferrers) {
            const known = staff.get(r.userId)
            staff.set(r.userId, {
                name: r.name ?? known?.name ?? r.userId,
                count: (known?.count ?? 0) + 1,
            })
        }
        const link = referral.link
        if (link) {
            const known = links.get(link.code)
            links.set(link.code, {
                label: known?.label ?? link.label,
                active: known?.active ?? link.active,
                count: (known?.count ?? 0) + 1,
            })
        }
    }
    for (const source of Array.isArray(selected) ? selected : [selected]) {
        if (source.startsWith("link:")) {
            const code = source.slice("link:".length)
            if (!links.has(code))
                links.set(code, { label: code, active: true, count: 0 })
        }
        if (source.startsWith("email:")) {
            const userId = source.slice("email:".length)
            if (!staff.has(userId))
                staff.set(userId, { name: userId, count: 0 })
        }
    }
    return [
        {
            options: [
                { value: "all", label: "All applicants", count: rows.length },
                { value: "any", label: "Referred", count: referred },
                {
                    value: "none",
                    label: "Not referred",
                    count: rows.length - referred,
                },
            ],
        },
        {
            heading: "Links",
            options: [...links.entries()]
                .sort((a, b) => a[1].label.localeCompare(b[1].label))
                .map(([code, link]) => ({
                    value: linkSource(code),
                    label: link.label,
                    detail: code,
                    ...(link.active ? {} : { badge: "Off" }),
                    count: link.count,
                })),
        },
        {
            heading: "Staff",
            options: [...staff.entries()]
                .sort((a, b) => a[1].name.localeCompare(b[1].name))
                .map(([userId, member]) => ({
                    value: emailSource(userId),
                    label: member.name,
                    count: member.count,
                })),
        },
    ].filter((group) => group.options.length > 0)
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
