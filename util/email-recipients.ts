import {
    AdmissionService,
    MailService,
    NewsletterService,
    RegistrationService,
    type ApplicantTag,
    type RecipientFilter,
    type StandardDecisionPreview,
} from "@/generated"
import { handleError } from "@/util/api-client"
import { APPLICANT_TAGS, tagLabel } from "@/util/applicant-tags"

export const DEFAULT_APPLICANT_FILTER: RecipientFilter = {
    track: "any",
    challenge: "any",
    tags: [],
    skipDecided: true,
    attendeesOnly: false,
}

/** The challenge filter applies only to Pro, and tags keep canonical order. */
export function normalizeFilter(filter: RecipientFilter): RecipientFilter {
    return {
        ...filter,
        challenge: filter.track === "pro" ? filter.challenge : "any",
        tags: APPLICANT_TAGS.filter((tag) => filter.tags.includes(tag)),
    }
}

/** A decision email needs at least one final tag. */
export function canSendDecision(tags: ApplicantTag[]): boolean {
    return tags.length > 0 && !tags.includes("IN_REVIEW")
}

export function applicantLabel(filter: RecipientFilter): string {
    const { track, challenge, tags, attendeesOnly } = normalizeFilter(filter)
    const parts = [
        track === "pro"
            ? "Pro"
            : track === "general"
              ? "General"
              : "Applicants",
    ]
    if (challenge === "finished") parts.push("challenge finished")
    if (challenge === "not_finished") parts.push("challenge not finished")
    if (tags.length) parts.push(tags.map(tagLabel).join(" or "))
    if (attendeesOnly) parts.push("attendees only")
    return parts.join(", ")
}

export function decisionLabel(tags: ApplicantTag[]): string {
    return `Decision: ${APPLICANT_TAGS.filter((tag) => tags.includes(tag))
        .map(tagLabel)
        .join(", ")}`
}

export function emailsToText(
    emails: string[],
    separator: "comma" | "newline",
): string {
    return emails.join(separator === "comma" ? ", " : "\n")
}

function csvCell(value: string): string {
    return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function emailsToCsv(emails: string[]): string {
    return ["email", ...emails.map(csvCell)].map((r) => `${r}\r\n`).join("")
}

// Close to zod's email check (adonix validates with z.string().email()).
const EMAIL_PATTERN =
    /^(?!\.)(?!.*\.\.)[a-z0-9_'+\-.]*[a-z0-9_+-]@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/

/** Split addresses into sendable and malformed. Both lists are trimmed,
 * lowercased and deduplicated; blank entries are dropped. */
export function splitValidEmails(emails: string[]): {
    valid: string[]
    invalid: string[]
} {
    const all = newsletterRecipients(emails)
    return {
        valid: all.filter((email) => EMAIL_PATTERN.test(email)),
        invalid: all.filter((email) => !EMAIL_PATTERN.test(email)),
    }
}

/** Current applicants that match the filter. Lists are never stored. */
export async function fetchApplicantEmails(filter: RecipientFilter) {
    const { emails } = handleError(
        await RegistrationService.postRegistrationRecipients({
            body: normalizeFilter(filter),
        }),
    )
    return splitValidEmails(emails)
}

export const ADMIN_ONLY_SEND_MESSAGE =
    "Only admins can send email. Ask an admin to send this list."

export function newsletterRecipients(subscribers: string[]): string[] {
    return [
        ...new Set(
            subscribers
                .map((email) => email.trim().toLowerCase())
                .filter(Boolean),
        ),
    ]
}

export type PreparedGroup =
    | { kind: "decision"; label: string; count: number; invalidCount: number }
    | { kind: "newsletter"; listName: string; label: string; emails: string[] }
    | { kind: "applicants"; label: string; emails: string[]; invalid: string[] }

function skippedAddresses(count: number) {
    return count
        ? ` Skipping ${count} invalid ${count === 1 ? "address" : "addresses"}.`
        : ""
}

export function groupConfirmation(group: PreparedGroup): string {
    if (group.kind === "decision") {
        const { count, label, invalidCount } = group
        return `Send this decision email to ${count} ${count === 1 ? "recipient" : "recipients"} in ${label}?${skippedAddresses(invalidCount)} Successful sends will lock those applications. This cannot be undone.`
    }
    const skipped =
        group.kind === "applicants"
            ? skippedAddresses(group.invalid.length)
            : ""
    return `Send this email to ${group.emails.length} recipients in ${group.label}?${skipped} This cannot be undone.`
}

/** The number of unsent decisions for these tags, without sending anything. */
export async function previewDecision(tags: ApplicantTag[]) {
    return handleError(
        await AdmissionService.postAdmissionDecisionEmailPreview({
            body: { tags },
        }),
    )
}

function requireUnsent({
    count,
    invalidCount,
}: {
    count: number
    invalidCount: number
}) {
    if (!count)
        throw new Error(
            `There are no unsent decisions with valid addresses.${skippedAddresses(invalidCount)} No email was sent.`,
        )
}

// The server checks the same unsent recipients again before it sends or locks anything.
export async function sendDecisionEmail(
    tags: ApplicantTag[],
    message: { subject: string; body: string },
    confirm: (group: PreparedGroup) => boolean,
) {
    if (!canSendDecision(tags))
        throw new Error(
            "Select at least one decision tag and remove In review.",
        )
    const { count, invalidCount, version } = await previewDecision(tags)
    requireUnsent({ count, invalidCount })
    if (
        !confirm({
            kind: "decision",
            label: decisionLabel(tags),
            count,
            invalidCount,
        })
    )
        return null
    return handleError(
        await AdmissionService.postAdmissionDecisionEmail({
            body: { tags, version, ...message },
        }),
    )
}

/** Every version of the standard decision email these tags would send. */
export async function previewStandardDecision(tags: ApplicantTag[]) {
    return handleError(
        await AdmissionService.postAdmissionDecisionEmailStandardPreview({
            body: { tags },
        }),
    )
}

export async function sendStandardDecisionTest(
    tags: ApplicantTag[],
    { version }: StandardDecisionPreview,
) {
    const result = handleError(
        await AdmissionService.postAdmissionDecisionEmailStandardTest({
            body: { tags, version },
        }),
    )
    if (!result.success)
        throw new Error(
            `Could not send every test email. ${result.errors.join(" ")}`,
        )
}

// Takes the tested preview instead of fetching a new one, so the server rejects
// the send if the recipients or their details changed after the test.
export async function sendStandardDecisionEmail(
    tags: ApplicantTag[],
    { count, invalidCount, version }: StandardDecisionPreview,
    confirm: (group: PreparedGroup) => boolean,
) {
    requireUnsent({ count, invalidCount })
    if (
        !confirm({
            kind: "decision",
            label: decisionLabel(tags),
            count,
            invalidCount,
        })
    )
        return null
    return handleError(
        await AdmissionService.postAdmissionDecisionEmailStandard({
            body: { tags, version },
        }),
    )
}

/** Fetch the applicants again right before confirmation, then send to exactly that list. */
export async function sendToApplicants(
    filter: RecipientFilter,
    message: { subject: string; body: string },
    confirm: (group: PreparedGroup) => boolean,
) {
    const { valid: emails, invalid } = await fetchApplicantEmails(filter)
    if (!emails.length)
        throw new Error(
            invalid.length
                ? "No applicants with a valid address match these filters. No email was sent."
                : "No applicants match these filters. No email was sent.",
        )
    const group: PreparedGroup = {
        kind: "applicants",
        label: applicantLabel(filter),
        emails,
        invalid,
    }
    if (!confirm(group)) return null
    const response = await MailService.postMailSend({
        body: { ...message, emails },
    })
    // Only admins may call /mail/send/. Say so plainly instead of the raw 403.
    if (response.response?.status === 403)
        throw new Error(ADMIN_ONLY_SEND_MESSAGE)
    return handleError(response)
}

/** Resolve newsletter subscribers immediately before confirmation. The server
 * sends to the list itself, with a personal unsubscribe link in each email. */
export async function sendToNewsletter(
    id: string,
    message: { subject: string; body: string },
    confirm: (group: PreparedGroup) => boolean,
) {
    if (!id) throw new Error("Select a newsletter list.")
    const newsletter = handleError(
        await NewsletterService.getNewsletterById({ path: { id } }),
    )
    const emails = newsletterRecipients(newsletter.subscribers)
    if (!emails.length)
        throw new Error("This newsletter has no recipients. No email was sent.")
    const group: PreparedGroup = {
        kind: "newsletter",
        listName: id,
        label: `Newsletter: ${id}`,
        emails,
    }
    if (!confirm(group)) return null
    return handleError(
        await MailService.postMailSendNewsletter({
            body: { ...message, listName: id },
        }),
    )
}
