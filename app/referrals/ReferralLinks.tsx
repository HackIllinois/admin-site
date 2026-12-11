"use client"

import type { ReferralLink } from "@/generated"
import {
    LINK_COUNT_COLUMNS,
    admissionsHref,
    linkSource,
    normalizeReferralCode,
    referralCodeError,
    referralLinkUrl,
    suggestReferralCode,
} from "@/util/referral"
import Link from "next/link"
import { FormEvent, useCallback, useEffect, useState } from "react"
import { errorMessage } from "../admissions/review/api"
import { createLink, deleteLink, listLinks, updateLink } from "./api"
import styles from "./style.module.scss"

const EMPTY_FORM = { label: "", code: "", givesBooster: false, notes: "" }

export function ReferralLinks() {
    const [links, setLinks] = useState<ReferralLink[] | null>(null)
    const [form, setForm] = useState(EMPTY_FORM)
    // Until the admin types a code, it follows the label
    const [codeEdited, setCodeEdited] = useState(false)
    const [showForm, setShowForm] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [copied, setCopied] = useState<string | null>(null)
    const [editing, setEditing] = useState<{
        code: string
        notes: string
    } | null>(null)

    const load = useCallback(async () => {
        try {
            setLinks(await listLinks())
        } catch (e) {
            setError(errorMessage(e))
            setLinks((current) => current ?? [])
        }
    }, [])

    useEffect(() => {
        load()
    }, [load])

    // Runs a change, then reloads the links. Returns false if it failed.
    const change = async (action: () => Promise<void>): Promise<boolean> => {
        setBusy(true)
        setError(null)
        try {
            await action()
            await load()
            return true
        } catch (e) {
            setError(errorMessage(e))
            return false
        } finally {
            setBusy(false)
        }
    }

    const code = normalizeReferralCode(form.code)
    const codeProblem = form.code === "" ? null : referralCodeError(form.code)

    const create = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const problem = referralCodeError(form.code)
        if (problem || form.label.trim() === "") {
            setError(problem ?? "Enter a label.")
            return
        }
        const created = await change(() =>
            createLink({
                code,
                label: form.label.trim(),
                givesBooster: form.givesBooster,
                ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
            }),
        )
        if (created) {
            setForm(EMPTY_FORM)
            setCodeEdited(false)
            setShowForm(false)
        }
    }

    const copy = async (link: ReferralLink) => {
        try {
            await navigator.clipboard.writeText(referralLinkUrl(link.code))
            setCopied(link.code)
        } catch {
            setError("Could not copy. Select the link and copy it by hand.")
        }
    }

    const remove = (link: ReferralLink) => {
        if (!window.confirm(`Delete the link "${link.label}"?`)) return
        change(() => deleteLink(link.code))
    }

    const saveNotes = async () => {
        if (!editing) return
        const saved = await change(() =>
            updateLink(editing.code, { notes: editing.notes.trim() }),
        )
        if (saved) setEditing(null)
    }

    return (
        <>
            <div className={styles.notice} role="note">
                Referral links are for people outside HackIllinois, for example
                influencers. To refer a person you know, use the Referrals tab.
            </div>

            <section className={styles.card}>
                <div className={styles.cardHeader}>
                    <h2 className={styles.cardTitle}>Referral links</h2>
                    {!showForm ? (
                        <button
                            type="button"
                            className={styles.primaryButton}
                            onClick={() => setShowForm(true)}
                        >
                            New link
                        </button>
                    ) : null}
                </div>

                {showForm ? (
                    <form className={styles.form} onSubmit={create}>
                        <label className={styles.field}>
                            <span>Label</span>
                            <input
                                className={styles.input}
                                placeholder="Jane Doe, Instagram"
                                value={form.label}
                                maxLength={200}
                                disabled={busy}
                                onChange={(e) => {
                                    const label = e.target.value
                                    setForm((f) => ({
                                        ...f,
                                        label,
                                        code: codeEdited
                                            ? f.code
                                            : suggestReferralCode(label),
                                    }))
                                }}
                            />
                        </label>
                        <label className={styles.field}>
                            <span>Code</span>
                            <input
                                className={styles.input}
                                placeholder="jane-doe"
                                value={form.code}
                                disabled={busy}
                                onChange={(e) => {
                                    setCodeEdited(true)
                                    setForm((f) => ({
                                        ...f,
                                        code: e.target.value,
                                    }))
                                }}
                            />
                            <span className={styles.hint}>
                                {codeProblem ??
                                    (code
                                        ? referralLinkUrl(code)
                                        : "The code is the end of the link.")}{" "}
                                The code cannot be changed later.
                            </span>
                        </label>
                        <label className={styles.checkbox}>
                            <input
                                type="checkbox"
                                checked={form.givesBooster}
                                disabled={busy}
                                onChange={(e) =>
                                    setForm((f) => ({
                                        ...f,
                                        givesBooster: e.target.checked,
                                    }))
                                }
                            />
                            <span>
                                Applicants from this link get the referral
                                booster (+1)
                                <span className={styles.hint}>
                                    Every person who uses the link gets it. This
                                    cannot be changed later.
                                </span>
                            </span>
                        </label>
                        <label className={styles.field}>
                            <span>Notes</span>
                            <textarea
                                className={styles.textarea}
                                placeholder="Who this is for, when they post, …"
                                value={form.notes}
                                maxLength={2000}
                                disabled={busy}
                                onChange={(e) =>
                                    setForm((f) => ({
                                        ...f,
                                        notes: e.target.value,
                                    }))
                                }
                            />
                        </label>
                        <div className={styles.formActions}>
                            <button
                                type="submit"
                                className={styles.primaryButton}
                                disabled={busy}
                            >
                                Create link
                            </button>
                            <button
                                type="button"
                                className={styles.secondaryButton}
                                disabled={busy}
                                onClick={() => setShowForm(false)}
                            >
                                Cancel
                            </button>
                        </div>
                    </form>
                ) : null}

                {error ? (
                    <p className={styles.error} role="alert">
                        {error}
                    </p>
                ) : null}

                {links === null ? (
                    <p className={styles.muted}>Loading links…</p>
                ) : links.length === 0 ? (
                    <p className={styles.muted}>No referral links yet.</p>
                ) : (
                    <div className={styles.tableScroll}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th scope="col">Link</th>
                                    <th scope="col">Booster</th>
                                    <th scope="col">Status</th>
                                    {LINK_COUNT_COLUMNS.map((column) => (
                                        <th
                                            key={column.key}
                                            scope="col"
                                            className={styles.number}
                                        >
                                            {column.label}
                                        </th>
                                    ))}
                                    <th scope="col">
                                        <span className={styles.srOnly}>
                                            Actions
                                        </span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {links.map((link) => (
                                    <tr key={link.code}>
                                        <td className={styles.linkCell}>
                                            <div className={styles.linkLabel}>
                                                {link.label}
                                            </div>
                                            <div className={styles.linkUrl}>
                                                <code>
                                                    {referralLinkUrl(link.code)}
                                                </code>
                                                <button
                                                    type="button"
                                                    className={
                                                        styles.linkButton
                                                    }
                                                    onClick={() => copy(link)}
                                                >
                                                    {copied === link.code
                                                        ? "Copied"
                                                        : "Copy"}
                                                </button>
                                            </div>
                                            {editing?.code === link.code ? (
                                                <div
                                                    className={styles.notesEdit}
                                                >
                                                    <textarea
                                                        className={
                                                            styles.textarea
                                                        }
                                                        aria-label={`Notes for ${link.label}`}
                                                        value={editing.notes}
                                                        maxLength={2000}
                                                        disabled={busy}
                                                        onChange={(e) =>
                                                            setEditing({
                                                                code: link.code,
                                                                notes: e.target
                                                                    .value,
                                                            })
                                                        }
                                                    />
                                                    <div
                                                        className={
                                                            styles.formActions
                                                        }
                                                    >
                                                        <button
                                                            type="button"
                                                            className={
                                                                styles.primaryButton
                                                            }
                                                            disabled={busy}
                                                            onClick={saveNotes}
                                                        >
                                                            Save notes
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className={
                                                                styles.secondaryButton
                                                            }
                                                            disabled={busy}
                                                            onClick={() =>
                                                                setEditing(null)
                                                            }
                                                        >
                                                            Cancel
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className={styles.notes}>
                                                    {link.notes ? (
                                                        <span>
                                                            {link.notes}
                                                        </span>
                                                    ) : null}
                                                    <button
                                                        type="button"
                                                        className={
                                                            styles.linkButton
                                                        }
                                                        onClick={() =>
                                                            setEditing({
                                                                code: link.code,
                                                                notes: link.notes,
                                                            })
                                                        }
                                                    >
                                                        {link.notes
                                                            ? "Edit notes"
                                                            : "Add notes"}
                                                    </button>
                                                </div>
                                            )}
                                        </td>
                                        <td>
                                            {link.givesBooster ? "+1" : "No"}
                                        </td>
                                        <td>
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={link.active}
                                                aria-label={`${link.label} is ${link.active ? "on" : "off"}`}
                                                className={styles.switch}
                                                disabled={busy}
                                                onClick={() =>
                                                    change(() =>
                                                        updateLink(link.code, {
                                                            active: !link.active,
                                                        }),
                                                    )
                                                }
                                            >
                                                <span
                                                    className={
                                                        styles.switchTrack
                                                    }
                                                    aria-hidden="true"
                                                />
                                                {link.active ? "On" : "Off"}
                                            </button>
                                        </td>
                                        {LINK_COUNT_COLUMNS.map((column) => (
                                            <td
                                                key={column.key}
                                                className={styles.number}
                                            >
                                                {link.counts[column.key]}
                                            </td>
                                        ))}
                                        <td className={styles.actions}>
                                            <Link
                                                className={styles.linkButton}
                                                href={admissionsHref(
                                                    linkSource(link.code),
                                                )}
                                            >
                                                View applicants
                                            </Link>
                                            {link.counts.claims === 0 ? (
                                                <button
                                                    type="button"
                                                    className={
                                                        styles.linkButton
                                                    }
                                                    disabled={busy}
                                                    onClick={() => remove(link)}
                                                >
                                                    Delete
                                                </button>
                                            ) : null}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
                <p className={styles.help}>
                    A link that is off takes no new applicants and gives no
                    booster. Its applicants stay in the counts, and turning it
                    on again brings the booster back. A link can be deleted only
                    while nobody has used it. Clicks are counted in PostHog (the
                    event <code>referral_link_opened</code>), not here.
                </p>
            </section>
        </>
    )
}
