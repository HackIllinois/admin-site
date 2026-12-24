"use client"

import type { ApplicantTag } from "@/generated"
import {
    initials,
    parseReimbursement,
    shouldSendDecision,
} from "@/util/review-decision"
import {
    hasFourPlusHackathons,
    NO_BOOSTERS,
    formatHumanTotal,
    readRubric,
    type BoosterChecks,
} from "@/util/review-rubric"
import { mergeReviewComment, parseReviewComment } from "@/util/review-comment"
import { assignableReviewers, reviewerRows } from "@/util/review-reviewers"
import { hasAdminAccess } from "@/util/staff-access"
import { finalGradeText } from "@/util/finalize-grades"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useState } from "react"
import {
    addReviewer,
    errorMessage,
    fetchNextId,
    fetchResumeUrl,
    loadReview,
    removeReviewer,
    submitRubric,
    submitTag,
    type ReviewData,
} from "./api"
import { DecisionCard } from "./DecisionCard"
import { ScoreCard } from "./ScoreCard"
import { TagPill, TrackPill } from "./TagPill"
import { applicantInterest, interestLabel } from "@/util/applicant-interest"
import { externalUrl } from "@/util/external-url"
import { autoReferralReason, referralLines } from "@/util/referral"
import styles from "./style.module.scss"

const ANSWERS: {
    key:
        | "application1"
        | "application2"
        | "application3"
        | "applicationOptional"
        | "hardwareInterest"
        | "firstHackathonReason"
        | "eventSuggestions"
    title: string
}[] = [
    {
        key: "application1",
        title: "Tell us about a project you have enjoyed working on, technical or non-technical.",
    },
    {
        key: "application2",
        title: "Pick a product you like: what's one thing you'd change to make it better and why?",
    },
    {
        key: "application3",
        title: "Why are you interested in attending hackathons, and what do you hope to gain out of HackIllinois?",
    },
    { key: "applicationOptional", title: "Optional question" },
    { key: "hardwareInterest", title: "Hardware interest" },
    { key: "firstHackathonReason", title: "Why this is their first hackathon" },
    { key: "eventSuggestions", title: "Event suggestions" },
]

export function ReviewPage() {
    const router = useRouter()
    const id = useSearchParams().get("id")

    const [data, setData] = useState<ReviewData | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)

    // Form state
    const [technical, setTechnical] = useState<number | null>(null)
    const [passion, setPassion] = useState<number | null>(null)
    const [boosters, setBoosters] = useState<BoosterChecks>(NO_BOOSTERS)
    const [tag, setTag] = useState<ApplicantTag>("IN_REVIEW")
    const [reimbursement, setReimbursement] = useState("")
    const [notes, setNotes] = useState("")
    const [saving, setSaving] = useState(false)
    const [busy, setBusy] = useState(false)
    const [saveError, setSaveError] = useState<string | null>(null)
    const [resumeLinkError, setResumeLinkError] = useState<string | null>(null)

    const applyData = useCallback((d: ReviewData) => {
        const mine = d.details.reviews.find((r) => r.reviewerId === d.myId)
        // An earlier rubric loads into the form so saving edits it
        const rubric = readRubric(mine)
        setData(d)
        setSaving(false)
        setTag(d.tag)
        setReimbursement("")
        // Earlier notes load into the box, so saving edits them, not erases them.
        setNotes(parseReviewComment(mine?.comment).notes)
        setSaveError(null)
        setTechnical(rubric.technical)
        setPassion(rubric.passion)
        setBoosters(
            rubric.boosters
                ? {
                      projects: rubric.boosters.projects,
                      bigCompany: rubric.boosters.bigCompany,
                      influencer: rubric.boosters.influencer,
                      hackathonWinner: rubric.boosters.hackathonWinner,
                      referral: rubric.boosters.referral,
                  }
                : NO_BOOSTERS,
        )
    }, [])

    // No id: find the next application, then put its id in the url.
    useEffect(() => {
        if (id) return
        setData(null)
        let cancelled = false
        setLoading(true)
        setLoadError(null)
        fetchNextId()
            .then((next) => {
                if (!cancelled) {
                    router.replace(
                        `/admissions/review?id=${encodeURIComponent(next)}`,
                    )
                }
            })
            .catch((e) => {
                if (!cancelled) {
                    setLoadError(errorMessage(e))
                    setLoading(false)
                }
            })
        return () => {
            cancelled = true
        }
    }, [id, router])

    useEffect(() => {
        if (!id) return
        let cancelled = false
        setLoading(true)
        setLoadError(null)
        loadReview(id)
            .then((d) => {
                if (!cancelled) {
                    applyData(d)
                    setLoading(false)
                }
            })
            .catch((e) => {
                if (!cancelled) {
                    setData(null)
                    setLoadError(errorMessage(e))
                    setLoading(false)
                }
            })
        return () => {
            cancelled = true
        }
    }, [id, applyData])

    const refreshReviewers = useCallback(async () => {
        if (!data) return
        const fresh = await loadReview(data.id)
        setData((prev) =>
            prev
                ? {
                      ...prev,
                      details: fresh.details,
                      reviewers: fresh.reviewers,
                  }
                : prev,
        )
    }, [data])

    const openResume = async () => {
        if (!data) return
        setResumeLinkError(null)

        const tab = window.open("", "_blank")
        try {
            const url = await fetchResumeUrl(data.id)
            if (tab) {
                tab.opener = null
                tab.location.href = url
            } else {
                window.open(url, "_blank", "noopener,noreferrer")
            }
        } catch (e) {
            tab?.close()
            setResumeLinkError(errorMessage(e))
        }
    }

    const downloadResume = async (fileName: string) => {
        if (!data) return
        setResumeLinkError(null)

        let url: string
        try {
            url = await fetchResumeUrl(data.id)
        } catch (e) {
            setResumeLinkError(errorMessage(e))
            return
        }

        try {
            const res = await fetch(url)
            if (!res.ok) {
                throw new Error(res.statusText)
            }

            const blobUrl = URL.createObjectURL(await res.blob())
            const link = document.createElement("a")
            link.href = blobUrl
            link.download = fileName

            link.click()
            URL.revokeObjectURL(blobUrl)
        } catch {
            window.open(url, "_blank", "noopener,noreferrer")
        }
    }

    const changeReviewer = async (action: () => Promise<void>) => {
        if (!data || !hasAdminAccess(data.myRoles)) {
            setSaveError("Only admins can reassign reviewers.")
            return
        }
        setBusy(true)
        setSaveError(null)
        try {
            await action()
            await refreshReviewers()
        } catch (e) {
            setSaveError(errorMessage(e))
        } finally {
            setBusy(false)
        }
    }

    const onSave = async () => {
        if (!data) return
        const { details } = data
        // The server refuses too; this keeps the message friendly
        if (details.locked && !hasAdminAccess(data.myRoles)) {
            setSaveError("Grades are finalized. Only admins can change them.")
            return
        }
        if (technical === null || passion === null) {
            setSaveError("Pick technical and passion scores before saving.")
            return
        }
        let amount = 0
        if (
            tag === "ADMITTED_REIMBURSED" &&
            shouldSendDecision(data.tag, tag, reimbursement)
        ) {
            const parsed = parseReimbursement(reimbursement)
            if (parsed === null) {
                setSaveError(
                    "Enter a travel reimbursement amount above $0, or choose Admitted.",
                )
                return
            }
            amount = parsed
        }

        const mine = details.reviews.find((x) => x.reviewerId === data.myId)
        // The rubric has no "changed the AI score" step; earlier reasons stay
        const comment = mergeReviewComment(mine?.comment, {
            edited: false,
            reason: "",
            notes,
        })

        setSaving(true)
        setSaveError(null)
        try {
            await submitRubric(data.id, {
                technical,
                passion,
                boosters,
                ...(comment ? { comment } : {}),
            })
            if (shouldSendDecision(data.tag, tag, reimbursement)) {
                const saved = await submitTag(data.id, tag, amount)
                setTag(saved)
                setData((prev) => (prev ? { ...prev, tag: saved } : prev))
            }
            router.push("/admissions/review")
        } catch (e) {
            setSaveError(errorMessage(e))
            setSaving(false)
        }
    }

    if (loading) {
        return (
            <div className={styles.page}>
                <p className={styles.muted}>Loading applicant…</p>
            </div>
        )
    }

    if (!data) {
        return (
            <div className={styles.page}>
                <Link href="/admissions" className={styles.back}>
                    ← All applicants
                </Link>
                <p className={styles.error} role="alert">
                    {loadError ?? "No applicant to review."}
                </p>
            </div>
        )
    }

    const reg = data.registration
    const portfolio = externalUrl(reg.portfolioLink)
    const myLegacyScore = readRubric(
        data.details.reviews.find((r) => r.reviewerId === data.myId),
    ).score
    const fullName = [reg.firstName, reg.lastName].filter(Boolean).join(" ")
    const referral = referralLines(data.details.referral)
    const names = new Map(data.staff.map((u) => [u.userId, u.name]))
    const reviewers = reviewerRows(data.reviewers, names, data.myId)
    const assigned = new Set(reviewers.map((r) => r.reviewerId))
    const canManageReviewers = hasAdminAccess(data.myRoles)
    // Finalized applications are read-only for everyone but admins
    const lockedForMe = data.details.locked && !canManageReviewers
    const addable = canManageReviewers
        ? assignableReviewers(data.staff, assigned, data.myId)
        : []

    return (
        <div className={styles.page}>
            <div className={styles.topBar}>
                <Link href="/admissions" className={styles.back}>
                    ← All applicants
                </Link>
            </div>

            <div className={styles.columns}>
                <section className={styles.main}>
                    <div className={styles.card}>
                        <div className={styles.identity}>
                            <span className={styles.avatar} aria-hidden="true">
                                {initials(fullName)}
                            </span>
                            <div className={styles.name}>
                                <h1>{fullName || "Unnamed applicant"}</h1>
                                <div>{reg.email}</div>
                            </div>
                            <TagPill tag={data.tag} dot />
                            {data.track ? (
                                <TrackPill track={data.track} dot />
                            ) : null}
                        </div>
                        <dl className={styles.facts}>
                            <div>
                                <dt>School</dt>
                                <dd>{reg.school || "—"}</dd>
                            </div>
                            <div>
                                <dt>Major · graduates</dt>
                                <dd>
                                    {reg.major || "—"} · {reg.graduate || "—"}
                                </dd>
                            </div>
                            <div>
                                <dt>Hackathons before</dt>
                                <dd>{reg.hackathonsParticipated || "—"}</dd>
                            </div>
                            <div>
                                <dt>Rubric average</dt>
                                <dd>{formatHumanTotal(data.humanTotal)}</dd>
                            </div>
                            <div>
                                <dt title="0.3 × AI score + 0.7 × normalized rubric score">
                                    Final grade
                                </dt>
                                <dd>
                                    {finalGradeText(data.details.finalGrade)}
                                    {data.details.locked ? (
                                        <span className={styles.lockedPill}>
                                            Locked
                                        </span>
                                    ) : null}
                                </dd>
                            </div>
                            <div>
                                <dt>Interest</dt>
                                <dd>{interestLabel(applicantInterest(reg))}</dd>
                            </div>
                            <div>
                                <dt>Referral</dt>
                                <dd>
                                    {referral.length > 0
                                        ? referral.map((line) => (
                                              <div key={line}>{line}</div>
                                          ))
                                        : "—"}
                                </dd>
                            </div>
                            <div>
                                <dt>Portfolio</dt>
                                <dd>
                                    {portfolio ? (
                                        <a
                                            href={portfolio}
                                            target="_blank"
                                            rel="noreferrer noopener"
                                        >
                                            {reg.portfolioLink}
                                        </a>
                                    ) : (
                                        reg.portfolioLink || "—"
                                    )}
                                </dd>
                            </div>
                            <div>
                                <dt>VC involvement</dt>
                                <dd>
                                    {reg.vcInvolvement?.length
                                        ? reg.vcInvolvement.join(", ")
                                        : "—"}
                                </dd>
                            </div>
                        </dl>
                    </div>

                    <div className={styles.card}>
                        <div className={styles.row}>
                            <h2 className={styles.cardTitle}>RESUME</h2>
                            {data.resumeUrl ? (
                                <div className={styles.buttonGroup}>
                                    <button
                                        type="button"
                                        className={styles.button}
                                        onClick={openResume}
                                    >
                                        Open full size
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.button}
                                        onClick={() =>
                                            downloadResume(
                                                `${fullName || data.id} resume.pdf`,
                                            )
                                        }
                                    >
                                        Download PDF
                                    </button>
                                </div>
                            ) : null}
                        </div>
                        {resumeLinkError ? (
                            <p className={styles.placeholder}>
                                {resumeLinkError}
                            </p>
                        ) : null}
                        {data.resumeUrl ? (
                            <div className={styles.resumeFrame}>
                                <iframe
                                    src={data.resumeUrl}
                                    title={`Resume of ${fullName}`}
                                />
                            </div>
                        ) : (
                            <p className={styles.placeholder}>
                                {data.resumeError}
                            </p>
                        )}
                    </div>

                    <div className={styles.card}>
                        <h2 className={styles.cardTitle}>WRITTEN ANSWERS</h2>
                        {ANSWERS.map(({ key, title }) => {
                            const text = reg[key]
                            return (
                                <div key={key} className={styles.answer}>
                                    <h3>{title}</h3>
                                    <p
                                        className={
                                            text ? undefined : styles.muted
                                        }
                                    >
                                        {text || "No answer."}
                                    </p>
                                </div>
                            )
                        })}
                    </div>
                </section>

                <aside className={styles.side}>
                    <ScoreCard
                        aiScore={data.details.aiScore}
                        aiReasons={data.details.aiReasons}
                        aiGradedAt={data.details.aiGradedAt}
                        technical={technical}
                        passion={passion}
                        boosters={boosters}
                        fourPlusHackathons={hasFourPlusHackathons(
                            reg.hackathonsParticipated,
                        )}
                        autoReferralReason={autoReferralReason(
                            data.details.referral,
                        )}
                        legacyScore={myLegacyScore}
                        disabled={saving || lockedForMe}
                        onTechnical={setTechnical}
                        onPassion={setPassion}
                        onBooster={(key, on) =>
                            setBoosters((prev) => ({ ...prev, [key]: on }))
                        }
                    />
                    <DecisionCard
                        tag={tag}
                        reimbursement={reimbursement}
                        reviewers={reviewers}
                        addable={addable}
                        myId={data.myId}
                        canManageReviewers={canManageReviewers}
                        notes={notes}
                        saving={saving}
                        busy={busy}
                        locked={lockedForMe}
                        onTag={setTag}
                        onReimbursement={setReimbursement}
                        onAddReviewer={(rid) =>
                            changeReviewer(() => addReviewer(data.id, rid))
                        }
                        onRemoveReviewer={(rid) =>
                            changeReviewer(() => removeReviewer(data.id, rid))
                        }
                        onNotes={setNotes}
                        onSave={onSave}
                    />
                    {saveError ? (
                        <p className={styles.error} role="alert">
                            {saveError}
                        </p>
                    ) : null}
                </aside>
            </div>
        </div>
    )
}
