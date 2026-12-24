import {
    AdmissionService,
    MailService,
    NewsletterService,
    type ApplicantTag,
} from "@/generated"
import { handleError } from "@/util/api-client"
import { APPLICANT_TAGS, tagLabel } from "@/util/applicant-tags"

export const DEFAULT_EMAIL_GROUP = "registration_submissions"
export const ADMISSION_TAGS_GROUP = "admission_tags"
const NEWSLETTER_PREFIX = "newsletter:"
const TAGS_PREFIX = "tags:"

/** Selection value for a union of admission tags, in canonical tag order. */
export function tagGroupValue(tags: ApplicantTag[]): string {
    const chosen = APPLICANT_TAGS.filter((tag) => tags.includes(tag))
    return `${TAGS_PREFIX}${chosen.join(",")}`
}

function parseTagGroup(selection: string): ApplicantTag[] {
    return APPLICANT_TAGS.filter((tag) =>
        selection.slice(TAGS_PREFIX.length).split(",").includes(tag),
    )
}

/** Union several tag email lists: trimmed, lowercased, deduplicated. */
export function tagRecipients(lists: string[][]): string[] {
    return newsletterRecipients(lists.flat())
}

export function countApplicantsByTag(
    applicants: { tag: ApplicantTag }[],
): Record<ApplicantTag, number> {
    const counts = Object.fromEntries(
        APPLICANT_TAGS.map((tag) => [tag, 0]),
    ) as Record<ApplicantTag, number>
    for (const { tag } of applicants) counts[tag] += 1
    return counts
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

/** Fetch current emails for one tag. Mailing lists are never stored. */
export async function fetchTagEmails(tag: ApplicantTag): Promise<string[]> {
    const data = handleError(
        await AdmissionService.getAdmissionApplicantsEmails({ query: { tag } }),
    )
    return newsletterRecipients(data.emails)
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

export const ADMIN_ONLY_SEND_MESSAGE =
    "Only admins can send email. Ask an admin to send this list."

export function newsletterGroupValue(id: string): string {
    return `${NEWSLETTER_PREFIX}${id}`
}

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
    | { kind: "registration"; label: string }
    | { kind: "newsletter"; listName: string; label: string; emails: string[] }
    | { kind: "tags"; label: string; emails: string[]; invalid: string[] }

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
    const audience =
        group.kind === "registration"
            ? "registration_submissions (submissions matched to attendee profiles)"
            : `${group.emails.length} recipients in ${group.label}`
    const skipped =
        group.kind === "tags" ? skippedAddresses(group.invalid.length) : ""
    return `Send this email to ${audience}?${skipped} This cannot be undone.`
}

// The server checks the same unsent recipients again before it sends or locks anything.
export async function sendDecisionEmail(
    tags: ApplicantTag[],
    message: { subject: string; body: string },
    confirm: (group: PreparedGroup) => boolean,
) {
    if (!tags.length || tags.includes("IN_REVIEW"))
        throw new Error(
            "Select at least one decision tag and remove In review.",
        )
    const { count, invalidCount, version } = handleError(
        await AdmissionService.postAdmissionDecisionEmailPreview({
            body: { tags },
        }),
    )
    if (!count)
        throw new Error(
            `There are no unsent decisions with valid addresses.${skippedAddresses(invalidCount)} No email was sent.`,
        )
    if (
        !confirm({
            kind: "decision",
            label: tags.map(tagLabel).join(", "),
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

/** Resolve newsletter subscribers immediately before confirmation. Never fall
 * back to registration recipients when a newsletter cannot be loaded. */
export async function sendEmailToGroup(
    selection: string,
    message: { subject: string; body: string },
    confirm: (group: PreparedGroup) => boolean,
) {
    let group: PreparedGroup
    if (selection === DEFAULT_EMAIL_GROUP) {
        group = { kind: "registration", label: DEFAULT_EMAIL_GROUP }
    } else if (selection.startsWith(TAGS_PREFIX)) {
        const tags = parseTagGroup(selection)
        if (!tags.length) throw new Error("Select at least one admission tag.")
        const lists = await Promise.all(tags.map(fetchTagEmails))
        const { valid: emails, invalid } = splitValidEmails(
            tagRecipients(lists),
        )
        if (!emails.length)
            throw new Error(
                invalid.length
                    ? "The selected admission tags have no valid recipients. No email was sent."
                    : "The selected admission tags have no recipients. No email was sent.",
            )
        group = {
            kind: "tags",
            label: `Admission tags: ${tags.map(tagLabel).join(", ")}`,
            emails,
            invalid,
        }
    } else {
        if (
            !selection.startsWith(NEWSLETTER_PREFIX) ||
            selection === NEWSLETTER_PREFIX
        ) {
            throw new Error("Select an available recipient group.")
        }
        const id = selection.slice(NEWSLETTER_PREFIX.length)
        const newsletter = handleError(
            await NewsletterService.getNewsletterById({ path: { id } }),
        )
        const emails = newsletterRecipients(newsletter.subscribers)
        if (!emails.length)
            throw new Error(
                "This newsletter group has no recipients. No email was sent.",
            )
        group = {
            kind: "newsletter",
            listName: id,
            label: `Newsletter: ${id}`,
            emails,
        }
    }

    if (!confirm(group)) return null
    const response =
        group.kind === "registration"
            ? await MailService.postMailSendAttendees({ body: message })
            : group.kind === "tags"
              ? await MailService.postMailSend({
                    body: { ...message, emails: group.emails },
                })
              : await MailService.postMailSendNewsletter({
                    body: { ...message, listName: group.listName },
                })
    // Only admins may call /mail/send/. Say so plainly instead of the raw 403.
    if (group.kind === "tags" && response.response?.status === 403)
        throw new Error(ADMIN_ONLY_SEND_MESSAGE)
    return handleError(response)
}
