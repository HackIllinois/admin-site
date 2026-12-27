"use client"
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
    AdmissionService,
    ApplicantTag,
    MailService,
    MailBulkSendResult,
    NewsletterService,
    NewsletterSubscription,
} from "@/generated"
import { handleError, useRoles } from "@/util/api-client"
import { hasAdminAccess } from "@/util/staff-access"
import { renderEmailBody, renderEmailPreview } from "@/util/email-template"
import styles from "./style.module.scss"
import ImagePicker from "./ImagePicker"
import { APPLICANT_TAGS, tagLabel, tagStyle } from "@/util/applicant-tags"
import {
    ADMISSION_TAGS_GROUP,
    DEFAULT_EMAIL_GROUP,
    countApplicantsByTag,
    emailsToCsv,
    emailsToText,
    fetchTagEmails,
    groupConfirmation,
    newsletterGroupValue,
    newsletterRecipients,
    type PreparedGroup,
    sendDecisionEmail,
    sendEmailToGroup,
    tagGroupValue,
} from "@/util/email-recipients"

const DEFAULT_TAGS: ApplicantTag[] = ["ADMITTED", "ADMITTED_REIMBURSED"]

type SendState =
    | { status: "editing" }
    | { status: "sending-self" }
    | { status: "sent-self" }
    | { status: "preparing-group" }
    | { status: "sending-group" }
    | { status: "sent-group" }
    | { status: "error"; message: string }

export default function Email() {
    const canAccessAdmissions = hasAdminAccess(useRoles())
    const [decisionEmail, setDecisionEmail] = useState(false)
    const [subject, setSubject] = useState("")
    const [body, setBody] = useState("")
    const [assetBaseUrl, setAssetBaseUrl] = useState("")
    const [recipientGroup, setRecipientGroup] = useState(DEFAULT_EMAIL_GROUP)
    const [newsletters, setNewsletters] = useState<NewsletterSubscription[]>([])
    const [groupsLoading, setGroupsLoading] = useState(true)
    const [groupsError, setGroupsError] = useState("")
    const [selectedTags, setSelectedTags] =
        useState<ApplicantTag[]>(DEFAULT_TAGS)
    const [tagCounts, setTagCounts] = useState<Record<
        ApplicantTag,
        number
    > | null>(null)
    const [tagsError, setTagsError] = useState("")
    const [listStatus, setListStatus] = useState("")
    const [skipped, setSkipped] = useState<string[]>([])
    const bodyRef = useRef<HTMLTextAreaElement>(null)
    const selectionRef = useRef({ start: 0, end: 0 })
    const previewRef = useRef<HTMLIFrameElement>(null)
    const [sendState, setSendState] = useState<SendState>({ status: "editing" })
    const [sendResult, setSendResult] = useState<MailBulkSendResult | null>(
        null,
    )

    const locked =
        sendState.status !== "editing" && sendState.status !== "error"

    const registrationSelected = recipientGroup === DEFAULT_EMAIL_GROUP
    const tagsSelected =
        canAccessAdmissions && recipientGroup === ADMISSION_TAGS_GROUP
    const sendingDecision = tagsSelected && decisionEmail
    const newsletterSelected = !registrationSelected && !tagsSelected
    const selectedNewsletter = newsletters.find(
        (newsletter) =>
            newsletterGroupValue(newsletter.newsletterId) === recipientGroup,
    )
    const tagTotal = tagCounts
        ? selectedTags.reduce((sum, tag) => sum + tagCounts[tag], 0)
        : 0
    const groupLabel = registrationSelected
        ? DEFAULT_EMAIL_GROUP
        : tagsSelected
          ? `${sendingDecision ? "Decision" : "Admission"} tags (${selectedTags.length})`
          : `Newsletter: ${selectedNewsletter?.newsletterId ?? "unavailable"}`
    const recipientCount = selectedNewsletter
        ? newsletterRecipients(selectedNewsletter.subscribers).length
        : 0
    const groupReady =
        registrationSelected ||
        (tagsSelected && selectedTags.length > 0) ||
        (newsletterSelected &&
            !groupsLoading &&
            !groupsError &&
            !!selectedNewsletter &&
            recipientCount > 0)

    const loadGroups = useCallback(async () => {
        setGroupsLoading(true)
        setGroupsError("")
        try {
            const data = handleError(await NewsletterService.getNewsletter())
            setNewsletters(
                [...data].sort((a, b) =>
                    a.newsletterId.localeCompare(b.newsletterId),
                ),
            )
        } catch (err) {
            setGroupsError(err instanceof Error ? err.message : String(err))
        } finally {
            setGroupsLoading(false)
        }
    }, [])

    useEffect(() => {
        void loadGroups()
    }, [loadGroups])

    const loadTagCounts = useCallback(async () => {
        setTagsError("")
        try {
            const rows = handleError(
                await AdmissionService.getAdmissionApplicants(),
            )
            setTagCounts(countApplicantsByTag(rows))
        } catch (err) {
            setTagsError(err instanceof Error ? err.message : String(err))
        }
    }, [])

    useEffect(() => {
        if (tagsSelected) void loadTagCounts()
    }, [loadTagCounts, tagsSelected])

    const toggleTag = (tag: ApplicantTag) => {
        setSelectedTags((current) =>
            current.includes(tag)
                ? current.filter((t) => t !== tag)
                : [...current, tag],
        )
        setSendState({ status: "editing" })
        setSendResult(null)
        setSkipped([])
    }

    const copyList = async (
        tag: ApplicantTag,
        separator: "comma" | "newline",
    ) => {
        setListStatus(`Loading ${tagLabel(tag)}…`)
        try {
            const emails = await fetchTagEmails(tag)
            await navigator.clipboard.writeText(emailsToText(emails, separator))
            setListStatus(
                `Copied ${emails.length} emails for ${tagLabel(tag)}.`,
            )
        } catch (err) {
            setListStatus(
                `Could not copy ${tagLabel(tag)}: ${err instanceof Error ? err.message : String(err)}`,
            )
        }
    }

    const downloadCsv = async (tag: ApplicantTag) => {
        setListStatus(`Loading ${tagLabel(tag)}…`)
        try {
            const emails = await fetchTagEmails(tag)
            const url = URL.createObjectURL(
                new Blob([emailsToCsv(emails)], { type: "text/csv" }),
            )
            const link = document.createElement("a")
            link.href = url
            link.download = `${tag.toLowerCase().replaceAll("_", "-")}.csv`
            link.click()
            URL.revokeObjectURL(url)
            setListStatus(
                `Downloaded ${emails.length} emails for ${tagLabel(tag)}.`,
            )
        } catch (err) {
            setListStatus(
                `Could not download ${tagLabel(tag)}: ${err instanceof Error ? err.message : String(err)}`,
            )
        }
    }

    useEffect(() => {
        setAssetBaseUrl(
            process.env.NEXT_PUBLIC_EMAIL_ASSET_BASE_URL ||
                window.location.origin,
        )
    }, [])

    const email = useMemo(() => {
        if (!assetBaseUrl) return { body: "", error: "" }
        try {
            return { body: renderEmailBody(body, assetBaseUrl), error: "" }
        } catch (err) {
            return {
                body: "",
                error: err instanceof Error ? err.message : String(err),
            }
        }
    }, [assetBaseUrl, body])

    // Keep srcDoc stable while editing so the iframe and artwork stay loaded.
    const previewHtml = useMemo(() => {
        if (!assetBaseUrl) return ""
        try {
            return renderEmailPreview(
                "",
                renderEmailBody(
                    '<div id="email-preview-body"></div>',
                    assetBaseUrl,
                    newsletterSelected,
                ),
            )
        } catch {
            // The existing email error reports invalid artwork configuration.
            return ""
        }
    }, [assetBaseUrl, newsletterSelected])

    const updatePreviewBody = useCallback(() => {
        const container =
            previewRef.current?.contentDocument?.getElementById(
                "email-preview-body",
            )
        if (container) container.innerHTML = body
    }, [body])

    const updatePreviewTitle = useCallback(() => {
        const document = previewRef.current?.contentDocument
        if (document) document.title = subject
    }, [subject])

    useEffect(updatePreviewBody, [updatePreviewBody, previewHtml])
    useEffect(updatePreviewTitle, [updatePreviewTitle])

    const handleSendSelf = async () => {
        if (!email.body) return
        setSendState({ status: "sending-self" })
        try {
            const result = await MailService.postMailSendSelf({
                body: {
                    subject,
                    body: email.body,
                    ...(newsletterSelected && selectedNewsletter
                        ? { newsletterId: selectedNewsletter.newsletterId }
                        : {}),
                },
            })
            handleError(result)
            setSendState({ status: "sent-self" })
        } catch (err) {
            setSendState({
                status: "error",
                message: err instanceof Error ? err.message : String(err),
            })
        }
    }

    const handleSendGroup = async () => {
        if (!email.body || !groupReady || sendState.status !== "sent-self")
            return
        setSendState({ status: "preparing-group" })
        setSkipped([])
        try {
            const message = { subject, body: email.body }
            const confirmGroup = (group: PreparedGroup) => {
                if (group.kind === "tags") setSkipped(group.invalid)
                if (!window.confirm(groupConfirmation(group))) return false
                setSendState({ status: "sending-group" })
                return true
            }
            const data = sendingDecision
                ? await sendDecisionEmail(selectedTags, message, confirmGroup)
                : await sendEmailToGroup(
                      tagsSelected
                          ? tagGroupValue(selectedTags)
                          : recipientGroup,
                      message,
                      confirmGroup,
                  )
            if (!data) {
                setSendState({ status: "sent-self" })
                return
            }
            setSendResult(data)
            setSendState({ status: "sent-group" })
        } catch (err) {
            setSendState({
                status: "error",
                message: err instanceof Error ? err.message : String(err),
            })
        }
    }

    const handleEdit = () => {
        setSkipped([])
        setSendState({ status: "editing" })
        setSendResult(null)
    }

    const insertImage = (html: string) => {
        const { start, end } = selectionRef.current
        setBody(
            (current) => current.slice(0, start) + html + current.slice(end),
        )
        const cursor = start + html.length
        selectionRef.current = { start: cursor, end: cursor }
        requestAnimationFrame(() => {
            bodyRef.current?.focus()
            bodyRef.current?.setSelectionRange(cursor, cursor)
        })
    }

    return (
        <div className={styles.container}>
            <div className={styles.header}>
                <h1>Email Preview</h1>
            </div>

            <div className={styles.subjectRow}>
                <label htmlFor="email-subject">Subject</label>
                <input
                    id="email-subject"
                    type="text"
                    placeholder="Enter email subject..."
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    disabled={locked}
                />
            </div>

            <div className={styles.recipientRow}>
                <label htmlFor="email-recipient-group">Recipient group</label>
                <div className={styles.recipientControls}>
                    <select
                        id="email-recipient-group"
                        value={recipientGroup}
                        disabled={locked}
                        aria-describedby="email-recipient-hint"
                        onChange={(event) => {
                            setRecipientGroup(event.target.value)
                            setDecisionEmail(false)
                            setSkipped([])
                            setSendState({ status: "editing" })
                            setSendResult(null)
                        }}
                    >
                        <option value={DEFAULT_EMAIL_GROUP}>
                            registration_submissions
                        </option>
                        {canAccessAdmissions && (
                            <option value={ADMISSION_TAGS_GROUP}>
                                Admission tags
                            </option>
                        )}
                        <optgroup label="Newsletter groups">
                            {newsletters.map((newsletter) => (
                                <option
                                    key={newsletter.newsletterId}
                                    value={newsletterGroupValue(
                                        newsletter.newsletterId,
                                    )}
                                >
                                    {newsletter.newsletterId} (
                                    {
                                        newsletterRecipients(
                                            newsletter.subscribers,
                                        ).length
                                    }{" "}
                                    recipients)
                                </option>
                            ))}
                        </optgroup>
                        {newsletterSelected && !selectedNewsletter && (
                            <option value={recipientGroup} disabled>
                                Selected newsletter unavailable
                            </option>
                        )}
                    </select>
                    <button
                        type="button"
                        disabled={locked || groupsLoading}
                        onClick={loadGroups}
                    >
                        {groupsLoading ? "Loading groups…" : "Refresh groups"}
                    </button>
                </div>
                <p className={styles.editorHint} id="email-recipient-hint">
                    {registrationSelected
                        ? "Current registration audience: submissions matched to attendee profiles. No year filter is applied."
                        : tagsSelected
                          ? "Applicants with the selected tags. Emails are fetched again when sending and duplicates are removed."
                          : `${recipientCount} unique recipients in this newsletter. Subscribers are checked again when sending. Each email includes a personal unsubscribe link.`}
                </p>
                {tagsSelected && (
                    <div className={styles.tagPicker}>
                        <div
                            role="group"
                            aria-label="Admission tags"
                            className={styles.tagChips}
                        >
                            {APPLICANT_TAGS.map((tag) => {
                                const on = selectedTags.includes(tag)
                                return (
                                    <button
                                        key={tag}
                                        type="button"
                                        aria-pressed={on}
                                        disabled={
                                            locked ||
                                            (sendingDecision &&
                                                tag === "IN_REVIEW")
                                        }
                                        className={`${styles.tagChip} ${on ? styles.tagChipOn : ""}`}
                                        onClick={() => toggleTag(tag)}
                                    >
                                        <span
                                            className={styles.tagDot}
                                            style={{
                                                background: tagStyle(tag).dot,
                                            }}
                                        />
                                        {tagLabel(tag)}
                                        <span className={styles.tagCount}>
                                            {tagCounts ? tagCounts[tag] : "…"}
                                        </span>
                                    </button>
                                )
                            })}
                        </div>
                        <label className={styles.decisionOption}>
                            <input
                                type="checkbox"
                                checked={decisionEmail}
                                disabled={
                                    locked || selectedTags.includes("IN_REVIEW")
                                }
                                aria-describedby="decision-hint"
                                onChange={(event) =>
                                    setDecisionEmail(event.target.checked)
                                }
                            />
                            This is a decision email
                        </label>
                        <p className={styles.editorHint} id="decision-hint">
                            {selectedTags.includes("IN_REVIEW")
                                ? "Remove In review to send a decision."
                                : sendingDecision
                                  ? "You’ll confirm how many people still need a decision. Each successful send makes the grades and tag final. After a Waitlisted email, admins can still change the tag. Sending a test to yourself never locks applications."
                                  : "Leave unchecked for reminders. Reminders do not change application locks."}
                        </p>
                        {!sendingDecision && (
                            <p className={styles.tagTotal}>
                                Sends to <strong>{tagTotal}</strong> people, one
                                email each.
                            </p>
                        )}
                        {selectedTags.length === 0 && (
                            <p className={styles.editorHint}>
                                Select at least one tag.
                            </p>
                        )}
                        {tagsError && (
                            <p className={styles.errorMessage} role="alert">
                                Could not load tag counts: {tagsError}
                            </p>
                        )}
                    </div>
                )}
                {groupsError && (
                    <p className={styles.errorMessage} role="alert">
                        Could not load newsletter groups: {groupsError}.
                        Registration submissions remain available. Select
                        Refresh groups to retry.
                    </p>
                )}
                {!groupsLoading && !groupsError && newsletters.length === 0 && (
                    <p className={styles.editorHint}>
                        No newsletter groups found.
                    </p>
                )}
                {newsletterSelected && !groupsLoading && !groupReady && (
                    <p className={styles.editorHint}>
                        This group is unavailable or empty. Select another group
                        or refresh the list.
                    </p>
                )}
            </div>

            <section
                className={styles.mailingLists}
                aria-labelledby="mailing-lists-title"
            >
                <h2 id="mailing-lists-title">Mailing lists</h2>
                <p className={styles.editorHint}>
                    One list per tag, built from current tags each time. Nothing
                    is saved.
                </p>
                {APPLICANT_TAGS.map((tag) => (
                    <div key={tag} className={styles.listRow}>
                        <span
                            className={styles.tagDot}
                            style={{ background: tagStyle(tag).dot }}
                        />
                        <div className={styles.listInfo}>
                            <div className={styles.listName}>
                                {tagLabel(tag)}
                            </div>
                            <div className={styles.listMeta}>
                                <span className={styles.tagCount}>
                                    {tagCounts ? tagCounts[tag] : "…"}
                                </span>{" "}
                                people
                            </div>
                        </div>
                        <button
                            type="button"
                            aria-label={`Copy emails for ${tagLabel(tag)}`}
                            onClick={() => copyList(tag, "comma")}
                        >
                            Copy emails
                        </button>
                        <button
                            type="button"
                            aria-label={`Copy emails for ${tagLabel(tag)}, one per line`}
                            onClick={() => copyList(tag, "newline")}
                        >
                            Copy lines
                        </button>
                        <button
                            type="button"
                            aria-label={`Download CSV for ${tagLabel(tag)}`}
                            onClick={() => downloadCsv(tag)}
                        >
                            CSV
                        </button>
                    </div>
                ))}
                <p className={styles.copyStatus} role="status">
                    {listStatus}
                </p>
            </section>

            <ImagePicker
                assetBaseUrl={assetBaseUrl}
                disabled={locked}
                onInsert={insertImage}
            />

            <div className={styles.editorLayout}>
                <div className={styles.editorPane}>
                    <label htmlFor="email-body">Body (HTML)</label>
                    <p className={styles.editorHint} id="email-body-hint">
                        The HackIllinois header and footer are included
                        automatically. Place your cursor where you want an
                        image, then select Insert image above.
                    </p>
                    <textarea
                        ref={bodyRef}
                        id="email-body"
                        aria-describedby="email-body-hint"
                        placeholder="Enter email body HTML..."
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        disabled={locked}
                        onSelect={(event) => {
                            selectionRef.current = {
                                start: event.currentTarget.selectionStart,
                                end: event.currentTarget.selectionEnd,
                            }
                        }}
                    />
                </div>

                <div className={styles.previewPane}>
                    <label>Preview</label>
                    <iframe
                        ref={previewRef}
                        className={styles.previewFrame}
                        srcDoc={previewHtml}
                        onLoad={() => {
                            updatePreviewBody()
                            updatePreviewTitle()
                        }}
                        sandbox="allow-same-origin"
                        title="Email Preview"
                    />
                </div>
            </div>

            {sendState.status === "error" && (
                <div className={styles.errorMessage}>{sendState.message}</div>
            )}

            {email.error && (
                <div className={styles.errorMessage} role="alert">
                    {email.error}
                </div>
            )}

            {skipped.length > 0 && (
                <div className={styles.skippedNotice} role="status">
                    <strong>
                        {skipped.length} invalid{" "}
                        {skipped.length === 1 ? "address" : "addresses"} skipped
                    </strong>{" "}
                    (not sent):
                    <ul>
                        {skipped.map((address) => (
                            <li key={address}>{address}</li>
                        ))}
                    </ul>
                </div>
            )}

            <div className={styles.actions}>
                {sendState.status === "editing" ||
                sendState.status === "error" ? (
                    <button
                        className={styles.sendSelfBtn}
                        onClick={handleSendSelf}
                        disabled={!subject || !body || !email.body}
                    >
                        Send to Self
                    </button>
                ) : sendState.status === "sending-self" ? (
                    <button className={styles.sendSelfBtn} disabled>
                        Sending...
                    </button>
                ) : sendState.status === "sent-self" ? (
                    <>
                        <button className={styles.editBtn} onClick={handleEdit}>
                            Edit
                        </button>
                        <button
                            className={styles.sendGroupBtn}
                            onClick={handleSendGroup}
                            disabled={!email.body || !groupReady}
                        >
                            Send to {groupLabel}
                        </button>
                    </>
                ) : sendState.status === "preparing-group" ||
                  sendState.status === "sending-group" ? (
                    <button className={styles.sendGroupBtn} disabled>
                        {sendState.status === "preparing-group"
                            ? "Checking recipients…"
                            : `Sending to ${groupLabel}…`}
                    </button>
                ) : sendState.status === "sent-group" ? (
                    <>
                        <button className={styles.editBtn} onClick={handleEdit}>
                            Edit
                        </button>
                        {sendResult && (
                            <div className={styles.resultInfo}>
                                <span>{groupLabel}: </span>
                                <span
                                    className={
                                        sendResult.success
                                            ? styles.successMessage
                                            : styles.errorMessage
                                    }
                                >
                                    {sendResult.success
                                        ? "Sent successfully"
                                        : "Completed with errors"}
                                </span>
                                <span>
                                    {" "}
                                    — {sendResult.successCount} succeeded,{" "}
                                    {sendResult.failedCount} failed
                                </span>
                                {sendingDecision && (
                                    <p
                                        className={styles.editorHint}
                                        role="status"
                                    >
                                        Only successful sends locked
                                        applications.
                                        {sendResult.failedCount > 0 &&
                                            " To retry, select Edit and send another test. The next decision email skips previous successes."}
                                    </p>
                                )}
                                {sendResult.errors.length > 0 && (
                                    <ul className={styles.errorList}>
                                        {sendResult.errors.map((err, i) => (
                                            <li key={i}>{err}</li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        )}
                    </>
                ) : null}
            </div>
            <p className={styles.sendHint}>
                {sendState.status === "sent-self"
                    ? `Test email sent. Check your inbox, then send to ${groupLabel}. Select Edit to change the message or recipient group.`
                    : sendState.status === "editing" ||
                        sendState.status === "error"
                      ? `Send to Self sends only a test email to your account. After it succeeds, you can send to ${groupLabel}.`
                      : ""}
            </p>
        </div>
    )
}
