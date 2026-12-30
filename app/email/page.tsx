"use client"
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
    ApplicantTag,
    MailService,
    MailBulkSendResult,
    NewsletterService,
    NewsletterSubscription,
    RecipientFilter,
    StandardDecisionPreview,
} from "@/generated"
import { handleError } from "@/util/api-client"
import { renderEmailBody, renderEmailPreview } from "@/util/email-template"
import styles from "./style.module.scss"
import Chip from "./Chip"
import ImagePicker from "./ImagePicker"
import StandardDecision from "./StandardDecision"
import { APPLICANT_TAGS, tagLabel, tagStyle } from "@/util/applicant-tags"
import {
    DEFAULT_APPLICANT_FILTER,
    applicantLabel,
    canSendDecision,
    decisionLabel,
    emailsToCsv,
    emailsToText,
    fetchApplicantEmails,
    groupConfirmation,
    newsletterRecipients,
    normalizeFilter,
    type PreparedGroup,
    previewDecision,
    previewStandardDecision,
    sendDecisionEmail,
    sendStandardDecisionEmail,
    sendStandardDecisionTest,
    sendToApplicants,
    sendToNewsletter,
} from "@/util/email-recipients"

type Mode = "applicants" | "newsletter"
type DecisionMessage = "standard" | "custom"

type SendState =
    | { status: "editing" }
    | { status: "sending-self" }
    | { status: "sent-self" }
    | { status: "preparing-group" }
    | { status: "sending-group" }
    | { status: "sent-group" }
    | { status: "error"; message: string }

type Audience =
    | { status: "loading" }
    | {
          status: "ready"
          count: number
          emails: string[] | null
          standard?: StandardDecisionPreview
      }
    | { status: "error"; message: string }

const TRACKS: { value: RecipientFilter["track"]; label: string }[] = [
    { value: "any", label: "Any" },
    { value: "pro", label: "Pro" },
    { value: "general", label: "General" },
]

const CHALLENGES: { value: RecipientFilter["challenge"]; label: string }[] = [
    { value: "any", label: "Any" },
    { value: "finished", label: "Finished" },
    { value: "not_finished", label: "Not finished" },
]

export default function Email() {
    const [mode, setMode] = useState<Mode>("applicants")
    const [filter, setFilter] = useState<RecipientFilter>(
        DEFAULT_APPLICANT_FILTER,
    )
    const [decisionEmail, setDecisionEmail] = useState(false)
    const [decisionMessage, setDecisionMessage] =
        useState<DecisionMessage>("standard")
    const [testedVersion, setTestedVersion] = useState("")
    const [newsletters, setNewsletters] = useState<NewsletterSubscription[]>([])
    const [newsletterId, setNewsletterId] = useState("")
    const [newslettersError, setNewslettersError] = useState("")
    const [audience, setAudience] = useState<Audience>({ status: "loading" })
    const [refreshKey, setRefreshKey] = useState(0)
    const [listStatus, setListStatus] = useState("")
    const [subject, setSubject] = useState("")
    const [body, setBody] = useState("")
    const [assetBaseUrl, setAssetBaseUrl] = useState("")
    const [skipped, setSkipped] = useState<string[]>([])
    const bodyRef = useRef<HTMLTextAreaElement>(null)
    const selectionRef = useRef({ start: 0, end: 0 })
    const previewRef = useRef<HTMLIFrameElement>(null)
    const audienceRequest = useRef(0)
    const [sendState, setSendState] = useState<SendState>({ status: "editing" })
    const [sendResult, setSendResult] = useState<MailBulkSendResult | null>(
        null,
    )

    const locked =
        sendState.status !== "editing" && sendState.status !== "error"
    const newsletterSelected = mode === "newsletter"
    const sendingDecision =
        mode === "applicants" && decisionEmail && canSendDecision(filter.tags)
    const sendingStandard = sendingDecision && decisionMessage === "standard"
    const standard = (audience.status === "ready" && audience.standard) || null
    const groupLabel = newsletterSelected
        ? `Newsletter: ${newsletterId}`
        : sendingDecision
          ? decisionLabel(filter.tags)
          : applicantLabel(filter)
    const count = audience.status === "ready" ? audience.count : null
    // Refresh can load a newer standard email than the one that was tested.
    const testOutdated =
        sendingStandard &&
        sendState.status === "sent-self" &&
        standard !== null &&
        standard.version !== testedVersion
    const groupReady = count !== null && count > 0 && !testOutdated

    const resetSend = () => {
        setSkipped([])
        setSendState({ status: "editing" })
        setSendResult(null)
    }

    const updateFilter = (change: Partial<RecipientFilter>) => {
        setFilter((current) => normalizeFilter({ ...current, ...change }))
        resetSend()
    }

    const toggleTag = (tag: ApplicantTag) => {
        const tags = filter.tags.includes(tag)
            ? filter.tags.filter((t) => t !== tag)
            : [...filter.tags, tag]
        updateFilter({ tags })
        if (!canSendDecision(tags)) setDecisionEmail(false)
    }

    const loadNewsletters = useCallback(async () => {
        setNewslettersError("")
        try {
            const data = handleError(await NewsletterService.getNewsletter())
            const sorted = [...data].sort((a, b) =>
                a.newsletterId.localeCompare(b.newsletterId),
            )
            setNewsletters(sorted)
            setNewsletterId((current) =>
                sorted.some((n) => n.newsletterId === current)
                    ? current
                    : (sorted[0]?.newsletterId ?? ""),
            )
        } catch (err) {
            setNewslettersError(
                err instanceof Error ? err.message : String(err),
            )
        }
    }, [])

    useEffect(() => {
        if (newsletterSelected) void loadNewsletters()
    }, [loadNewsletters, newsletterSelected, refreshKey])

    // Count the current audience whenever it changes. Older answers are ignored.
    useEffect(() => {
        const request = ++audienceRequest.current
        const settle = (next: Audience) => {
            if (request === audienceRequest.current) setAudience(next)
        }
        const fail = (err: unknown) =>
            settle({
                status: "error",
                message: err instanceof Error ? err.message : String(err),
            })
        if (newsletterSelected) {
            const newsletter = newsletters.find(
                (n) => n.newsletterId === newsletterId,
            )
            if (!newsletter) {
                settle({ status: "loading" })
                return
            }
            const emails = newsletterRecipients(newsletter.subscribers)
            settle({ status: "ready", count: emails.length, emails })
            return
        }
        settle({ status: "loading" })
        if (sendingStandard) {
            previewStandardDecision(filter.tags)
                .then((standard) =>
                    settle({
                        status: "ready",
                        count: standard.count,
                        emails: null,
                        standard,
                    }),
                )
                .catch(fail)
            return
        }
        if (sendingDecision) {
            previewDecision(filter.tags)
                .then(({ count }) =>
                    settle({ status: "ready", count, emails: null }),
                )
                .catch(fail)
            return
        }
        fetchApplicantEmails(filter)
            .then(({ valid }) =>
                settle({ status: "ready", count: valid.length, emails: valid }),
            )
            .catch(fail)
    }, [
        newsletterSelected,
        newsletters,
        newsletterId,
        sendingDecision,
        sendingStandard,
        filter,
        refreshKey,
    ])

    const copyList = async (separator: "comma" | "newline") => {
        if (audience.status !== "ready" || !audience.emails) return
        try {
            await navigator.clipboard.writeText(
                emailsToText(audience.emails, separator),
            )
            setListStatus(`Copied ${audience.emails.length} emails.`)
        } catch (err) {
            setListStatus(
                `Could not copy: ${err instanceof Error ? err.message : String(err)}`,
            )
        }
    }

    const downloadCsv = () => {
        if (audience.status !== "ready" || !audience.emails) return
        const url = URL.createObjectURL(
            new Blob([emailsToCsv(audience.emails)], { type: "text/csv" }),
        )
        const link = document.createElement("a")
        link.href = url
        link.download = "recipients.csv"
        link.click()
        URL.revokeObjectURL(url)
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
        if (sendingStandard ? !standard : !email.body) return
        setSendState({ status: "sending-self" })
        try {
            if (sendingStandard && standard) {
                await sendStandardDecisionTest(filter.tags, standard)
                setTestedVersion(standard.version)
                setSendState({ status: "sent-self" })
                return
            }
            const result = await MailService.postMailSendSelf({
                body: {
                    subject,
                    body: email.body,
                    ...(newsletterSelected && newsletterId
                        ? { newsletterId }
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
            if (sendingStandard) setRefreshKey((key) => key + 1)
        }
    }

    const handleSendGroup = async () => {
        if (
            (sendingStandard ? !standard : !email.body) ||
            !groupReady ||
            sendState.status !== "sent-self"
        )
            return
        setSendState({ status: "preparing-group" })
        setSkipped([])
        try {
            const message = { subject, body: email.body }
            const confirmGroup = (group: PreparedGroup) => {
                if (group.kind === "applicants") setSkipped(group.invalid)
                if (!window.confirm(groupConfirmation(group))) return false
                setSendState({ status: "sending-group" })
                return true
            }
            const data = newsletterSelected
                ? await sendToNewsletter(newsletterId, message, confirmGroup)
                : sendingStandard && standard
                  ? await sendStandardDecisionEmail(
                        filter.tags,
                        standard,
                        confirmGroup,
                    )
                  : sendingDecision
                    ? await sendDecisionEmail(
                          filter.tags,
                          message,
                          confirmGroup,
                      )
                    : await sendToApplicants(filter, message, confirmGroup)
            if (!data) {
                setSendState({ status: "sent-self" })
                return
            }
            setSendResult(data)
            setSendState({ status: "sent-group" })
            setRefreshKey((key) => key + 1)
        } catch (err) {
            setSendState({
                status: "error",
                message: err instanceof Error ? err.message : String(err),
            })
            if (sendingStandard) setRefreshKey((key) => key + 1)
        }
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
                <h1>Email</h1>
            </div>

            <section
                className={styles.recipients}
                aria-labelledby="email-recipients-title"
            >
                <h2 id="email-recipients-title">Recipients</h2>
                <div
                    role="group"
                    aria-label="Audience"
                    className={`${styles.segmented} ${styles.audienceSwitch}`}
                >
                    {(["applicants", "newsletter"] as const).map((value) => (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={mode === value}
                            disabled={locked}
                            onClick={() => {
                                setMode(value)
                                setDecisionEmail(false)
                                resetSend()
                            }}
                        >
                            {value === "applicants"
                                ? "Applicants"
                                : "Newsletter"}
                        </button>
                    ))}
                </div>

                {mode === "applicants" ? (
                    <div className={styles.filters}>
                        {!sendingDecision && (
                            <div className={styles.filterRow}>
                                <span className={styles.filterLabel}>
                                    Track
                                </span>
                                <div
                                    role="group"
                                    aria-label="Track"
                                    className={styles.tagChips}
                                >
                                    {TRACKS.map(({ value, label }) => (
                                        <Chip
                                            key={value}
                                            on={filter.track === value}
                                            disabled={locked}
                                            onClick={() =>
                                                updateFilter({ track: value })
                                            }
                                        >
                                            {label}
                                        </Chip>
                                    ))}
                                </div>
                            </div>
                        )}
                        {!sendingDecision && filter.track === "pro" && (
                            <div className={styles.filterRow}>
                                <span className={styles.filterLabel}>
                                    Pro track challenge
                                </span>
                                <div
                                    role="group"
                                    aria-label="Pro track challenge"
                                    className={styles.tagChips}
                                >
                                    {CHALLENGES.map(({ value, label }) => (
                                        <Chip
                                            key={value}
                                            on={filter.challenge === value}
                                            disabled={locked}
                                            onClick={() =>
                                                updateFilter({
                                                    challenge: value,
                                                })
                                            }
                                        >
                                            {label}
                                        </Chip>
                                    ))}
                                </div>
                            </div>
                        )}
                        <div className={styles.filterRow}>
                            <span className={styles.filterLabel}>
                                Admission tag
                            </span>
                            <div
                                role="group"
                                aria-label="Admission tags"
                                className={styles.tagChips}
                            >
                                {APPLICANT_TAGS.map((tag) => (
                                    <Chip
                                        key={tag}
                                        on={filter.tags.includes(tag)}
                                        disabled={
                                            locked ||
                                            (sendingDecision &&
                                                tag === "IN_REVIEW")
                                        }
                                        onClick={() => toggleTag(tag)}
                                    >
                                        <span
                                            className={styles.tagDot}
                                            style={{
                                                background: tagStyle(tag).dot,
                                            }}
                                        />
                                        {tagLabel(tag)}
                                    </Chip>
                                ))}
                            </div>
                        </div>
                        <div className={styles.options}>
                            {!sendingDecision && (
                                <>
                                    <label>
                                        <input
                                            type="checkbox"
                                            checked={filter.skipDecided}
                                            disabled={locked}
                                            onChange={(event) =>
                                                updateFilter({
                                                    skipDecided:
                                                        event.target.checked,
                                                })
                                            }
                                        />
                                        Skip people who already got a decision
                                        email
                                    </label>
                                    <label>
                                        <input
                                            type="checkbox"
                                            checked={filter.attendeesOnly}
                                            disabled={locked}
                                            onChange={(event) =>
                                                updateFilter({
                                                    attendeesOnly:
                                                        event.target.checked,
                                                })
                                            }
                                        />
                                        Attendees only
                                    </label>
                                </>
                            )}
                            <label
                                title={
                                    canSendDecision(filter.tags)
                                        ? undefined
                                        : "Select only decision tags (not In review)."
                                }
                            >
                                <input
                                    type="checkbox"
                                    checked={sendingDecision}
                                    disabled={
                                        locked || !canSendDecision(filter.tags)
                                    }
                                    onChange={(event) => {
                                        setDecisionEmail(event.target.checked)
                                        setDecisionMessage("standard")
                                        resetSend()
                                    }}
                                />
                                This is a decision email
                            </label>
                        </div>
                        {sendingDecision && (
                            <div className={styles.filterRow}>
                                <span className={styles.filterLabel}>
                                    Message
                                </span>
                                <div
                                    role="group"
                                    aria-label="Message"
                                    className={styles.segmented}
                                >
                                    {(["standard", "custom"] as const).map(
                                        (value) => (
                                            <button
                                                key={value}
                                                type="button"
                                                aria-pressed={
                                                    decisionMessage === value
                                                }
                                                disabled={locked}
                                                onClick={() => {
                                                    setDecisionMessage(value)
                                                    resetSend()
                                                }}
                                            >
                                                {value === "standard"
                                                    ? "Standard email"
                                                    : "Write my own"}
                                            </button>
                                        ),
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className={styles.filters}>
                        <div className={styles.filterRow}>
                            <label
                                className={styles.filterLabel}
                                htmlFor="email-newsletter"
                            >
                                List
                            </label>
                            <select
                                id="email-newsletter"
                                value={newsletterId}
                                disabled={locked || newsletters.length === 0}
                                onChange={(event) => {
                                    setNewsletterId(event.target.value)
                                    resetSend()
                                }}
                            >
                                {newsletters.length === 0 && (
                                    <option value="">No newsletters</option>
                                )}
                                {newsletters.map((newsletter) => (
                                    <option
                                        key={newsletter.newsletterId}
                                        value={newsletter.newsletterId}
                                    >
                                        {newsletter.newsletterId}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {newslettersError && (
                            <p className={styles.errorMessage} role="alert">
                                Could not load newsletters: {newslettersError}
                            </p>
                        )}
                    </div>
                )}

                <div className={styles.countRow}>
                    <span aria-live="polite" aria-atomic="true">
                        {audience.status === "loading" ? (
                            "…"
                        ) : audience.status === "error" ? (
                            <span className={styles.errorMessage}>
                                Could not load recipients: {audience.message}
                            </span>
                        ) : (
                            <>
                                <strong>{audience.count}</strong>{" "}
                                {audience.count === 1
                                    ? "recipient"
                                    : "recipients"}
                            </>
                        )}
                    </span>
                    <span className={styles.countActions}>
                        <button
                            type="button"
                            onClick={() => setRefreshKey((key) => key + 1)}
                        >
                            Refresh
                        </button>
                        {audience.status === "ready" && audience.emails && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => copyList("comma")}
                                >
                                    Copy emails
                                </button>
                                <button
                                    type="button"
                                    onClick={() => copyList("newline")}
                                >
                                    Copy lines
                                </button>
                                <button type="button" onClick={downloadCsv}>
                                    CSV
                                </button>
                            </>
                        )}
                    </span>
                </div>
                {listStatus && (
                    <p className={styles.copyStatus} role="status">
                        {listStatus}
                    </p>
                )}
            </section>

            {sendingStandard ? (
                <StandardDecision preview={standard} />
            ) : (
                <>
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

                    <ImagePicker
                        assetBaseUrl={assetBaseUrl}
                        disabled={locked}
                        onInsert={insertImage}
                    />

                    <div className={styles.editorLayout}>
                        <div className={styles.editorPane}>
                            <label htmlFor="email-body">Body (HTML)</label>
                            <p
                                className={styles.editorHint}
                                id="email-body-hint"
                            >
                                The HackIllinois header and footer are included
                                automatically. Place your cursor where you want
                                an image, then select Insert image above.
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
                                        start: event.currentTarget
                                            .selectionStart,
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
                </>
            )}

            {sendState.status === "error" && (
                <div className={styles.errorMessage}>{sendState.message}</div>
            )}

            {!sendingStandard && email.error && (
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
                        disabled={
                            sendingStandard
                                ? !standard?.count
                                : !subject || !body || !email.body
                        }
                    >
                        {sendingStandard && (standard?.versions.length ?? 0) > 1
                            ? "Send Every Version to Self"
                            : "Send to Self"}
                    </button>
                ) : sendState.status === "sending-self" ? (
                    <button className={styles.sendSelfBtn} disabled>
                        Sending...
                    </button>
                ) : sendState.status === "sent-self" ? (
                    <>
                        <button className={styles.editBtn} onClick={resetSend}>
                            Edit
                        </button>
                        <button
                            className={styles.sendGroupBtn}
                            onClick={handleSendGroup}
                            disabled={
                                (!sendingStandard && !email.body) || !groupReady
                            }
                        >
                            Send to {groupLabel}
                            {count !== null && ` (${count})`}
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
                        <button className={styles.editBtn} onClick={resetSend}>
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
                                {sendingDecision &&
                                    sendResult.failedCount > 0 && (
                                        <p
                                            className={styles.editorHint}
                                            role="status"
                                        >
                                            Only successful sends locked
                                            applications. To retry, select Edit
                                            and send another test. The next
                                            decision email skips previous
                                            successes.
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
            {sendState.status === "sent-self" && (
                <p className={styles.sendHint}>
                    {testOutdated
                        ? "The recipients or their details changed since your test. Select Edit and send another test."
                        : "Test email sent. Check your inbox, then send to the group."}
                </p>
            )}
        </div>
    )
}
