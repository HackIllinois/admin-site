"use client"

import type { ApplicantTag, ReferralEmail } from "@/generated"
import { tagLabel } from "@/util/applicant-tags"
import {
    REFERRAL_STATUS_LABELS,
    emailSource,
    admissionsHref,
    isValidReferralEmail,
    referralCountsByStaff,
} from "@/util/referral"
import Link from "next/link"
import { FormEvent, useCallback, useEffect, useState } from "react"
import { errorMessage } from "../admissions/review/api"
import {
    addEmailReferral,
    listEmailReferrals,
    loadApplicantTags,
    removeEmailReferral,
} from "./api"
import styles from "./style.module.scss"

function formatDate(ms: number): string {
    return new Date(ms).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
    })
}

export function EmailReferrals(props: { myId: string; isAdmin: boolean }) {
    const { myId, isAdmin } = props
    const [referrals, setReferrals] = useState<ReferralEmail[] | null>(null)
    const [tags, setTags] = useState<Map<string, ApplicantTag>>(new Map())
    const [email, setEmail] = useState("")
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const load = useCallback(async () => {
        try {
            const [rows, applicantTags] = await Promise.all([
                listEmailReferrals(isAdmin),
                // Decisions are only shown to admins
                isAdmin ? loadApplicantTags() : new Map<string, ApplicantTag>(),
            ])
            setReferrals(rows)
            setTags(applicantTags)
        } catch (e) {
            setError(errorMessage(e))
            setReferrals((current) => current ?? [])
        }
    }, [isAdmin])

    useEffect(() => {
        load()
    }, [load])

    const add = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (!isValidReferralEmail(email)) {
            setError("Enter a full email address.")
            return
        }
        setBusy(true)
        setError(null)
        try {
            await addEmailReferral(email.trim())
            setEmail("")
            await load()
        } catch (e) {
            setError(errorMessage(e))
        } finally {
            setBusy(false)
        }
    }

    const remove = async (referral: ReferralEmail) => {
        if (!window.confirm(`Remove the referral for ${referral.email}?`))
            return
        setBusy(true)
        setError(null)
        try {
            await removeEmailReferral(referral.id)
            await load()
        } catch (e) {
            setError(errorMessage(e))
        } finally {
            setBusy(false)
        }
    }

    const staffCounts = isAdmin ? referralCountsByStaff(referrals ?? []) : []

    return (
        <>
            <section className={styles.card}>
                <h2 className={styles.cardTitle}>Refer a person</h2>
                <p className={styles.help}>
                    Enter the email of the Google account that the person
                    applies with. Their application is marked as referred by you
                    and gets the referral booster. You can add a referral before
                    or after the person applies.
                </p>
                <form className={styles.inlineForm} onSubmit={add}>
                    <label className={styles.srOnly} htmlFor="referral-email">
                        Email to refer
                    </label>
                    <input
                        id="referral-email"
                        type="email"
                        className={styles.input}
                        placeholder="person@example.com"
                        value={email}
                        disabled={busy}
                        onChange={(e) => setEmail(e.target.value)}
                    />
                    <button
                        type="submit"
                        className={styles.primaryButton}
                        disabled={busy || email.trim() === ""}
                    >
                        Add referral
                    </button>
                </form>
                {error ? (
                    <p className={styles.error} role="alert">
                        {error}
                    </p>
                ) : null}
            </section>

            {isAdmin && staffCounts.length > 0 ? (
                <section className={styles.card}>
                    <h2 className={styles.cardTitle}>Referrals by staff</h2>
                    <div className={styles.chips}>
                        {staffCounts.map((staff) => (
                            <Link
                                key={staff.referrerId}
                                className={styles.chip}
                                href={admissionsHref(
                                    emailSource(staff.referrerId),
                                )}
                                title="Show their referred applicants"
                            >
                                {staff.name}
                                <span className={styles.chipCount}>
                                    {staff.count}
                                </span>
                            </Link>
                        ))}
                    </div>
                </section>
            ) : null}

            <section className={styles.card}>
                <h2 className={styles.cardTitle}>
                    {isAdmin ? "All email referrals" : "Your referrals"}
                </h2>
                {referrals === null ? (
                    <p className={styles.muted}>Loading referrals…</p>
                ) : referrals.length === 0 ? (
                    <p className={styles.muted}>No referrals yet.</p>
                ) : (
                    <div className={styles.tableScroll}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th scope="col">Email</th>
                                    {isAdmin ? (
                                        <th scope="col">Referred by</th>
                                    ) : null}
                                    <th scope="col">Application</th>
                                    {isAdmin ? (
                                        <th scope="col">Decision</th>
                                    ) : null}
                                    <th scope="col">Added</th>
                                    <th scope="col">
                                        <span className={styles.srOnly}>
                                            Actions
                                        </span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {referrals.map((referral) => {
                                    const tag =
                                        referral.status === "SUBMITTED" &&
                                        referral.userId
                                            ? tags.get(referral.userId)
                                            : undefined
                                    return (
                                        <tr key={referral.id}>
                                            <td>{referral.email}</td>
                                            {isAdmin ? (
                                                <td>
                                                    {referral.referrerId ===
                                                    myId
                                                        ? "You"
                                                        : (referral.referrerName ??
                                                          referral.referrerId)}
                                                </td>
                                            ) : null}
                                            <td>
                                                <span
                                                    className={styles.status}
                                                    data-status={
                                                        referral.status
                                                    }
                                                >
                                                    {
                                                        REFERRAL_STATUS_LABELS[
                                                            referral.status
                                                        ]
                                                    }
                                                </span>
                                            </td>
                                            {isAdmin ? (
                                                <td>
                                                    {tag ? tagLabel(tag) : "—"}
                                                </td>
                                            ) : null}
                                            <td>
                                                {formatDate(referral.createdAt)}
                                            </td>
                                            <td className={styles.actions}>
                                                <button
                                                    type="button"
                                                    className={
                                                        styles.linkButton
                                                    }
                                                    disabled={busy}
                                                    onClick={() =>
                                                        remove(referral)
                                                    }
                                                >
                                                    Remove
                                                </button>
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </>
    )
}
