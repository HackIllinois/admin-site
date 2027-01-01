"use client"

import type { ApplicantTag } from "@/generated"
import {
    initials,
    parseReimbursement,
    shouldSendDecision,
    suggestedReimbursement,
} from "@/util/review-decision"
import {
    hasFourPlusHackathons,
    isScoredReview,
    NO_BOOSTERS,
    formatHumanTotal,
    readRubric,
    type BoosterChecks,
} from "@/util/review-rubric"
import { mergeReviewComment, parseReviewComment } from "@/util/review-comment"
import { assignableReviewers, reviewerRows } from "@/util/review-reviewers"
import { canSetTag, isTagLocked, lockReason } from "@/util/admissions/tag-rules"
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
import { gradedBy } from "@/util/admissions-list"
import { localPreviewEnabled } from "@/util/local-preview"
import { DecisionCard, TAG_PICKER_ID } from "./DecisionCard"
import { ScoreCard } from "./ScoreCard"
import { TagPill, TrackPill } from "./TagPill"
import { applicantInterest, interestLabel } from "@/util/applicant-interest"
import { externalUrl } from "@/util/external-url"
import { autoReferralReason, referralLines } from "@/util/referral"
import { applicationQuestions } from "@/util/admissions/questions"
import styles from "./style.module.scss"

// The tag choices can sit below the fold, or inside the scrolling review column
function showTagPicker() {
    const picker = document.getElementById(TAG_PICKER_ID)
    picker?.scrollIntoView({ block: "center" })
    picker?.focus({ preventScroll: true })
}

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
    const [reviewChanged, setReviewChanged] = useState(false)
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
        setReviewChanged(false)
        setReimbursement(d.reimbursement?.toString() ?? "")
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
                      lock: fresh.lock,
                      reviewers: fresh.reviewers,
                      reviewerScores: fresh.reviewerScores,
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
        if (!data || data.lock || !hasAdminAccess(data.myRoles)) {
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
        if (!data || saving || busy || localPreviewEnabled()) return
        const admin = hasAdminAccess(data.myRoles)
        if (data.details.locked && !admin) return
        if (data.lock && data.lock.state !== "sent") return
        const decisionChanged =
            !isTagLocked(data.lock, admin) &&
            canSetTag(admin, data.tag, tag) &&
            (admin
                ? shouldSendDecision(
                      data.tag,
                      tag,
                      reimbursement,
                      data.reimbursement,
                  )
                : tag !== data.tag)
        if (data.lock && !decisionChanged && !reviewChanged) {
            setSaveError("There are no changes to save.")
            return
        }
        let amount = 0
        if (decisionChanged && tag === "ADMITTED_REIMBURSED") {
            const cap = data.reimbursementCap
            const parsed = parseReimbursement(reimbursement, cap)
            if (parsed === null) {
                setSaveError(
                    cap == null
                        ? "Confirm the Travel cap before saving a reimbursed decision."
                        : `Enter more than $0 and no more than $${cap}, or choose Admitted.`,
                )
                return
            }
            amount = parsed
        }

        // A decision-only save must not add a review or change an existing score.
        let review
        if (reviewChanged || !decisionChanged) {
            if (technical === null || passion === null) {
                setSaveError("Pick technical and passion scores before saving.")
                return
            }
            const mine = data.details.reviews.find(
                (r) => r.reviewerId === data.myId,
            )
            const comment = mergeReviewComment(mine?.comment, {
                edited: false,
                reason: "",
                notes,
            })
            review = {
                technical,
                passion,
                boosters,
                ...(comment ? { comment } : {}),
            }
        }
        setSaving(true)
        setSaveError(null)
        try {
            if (review) await submitRubric(data.id, review)
            if (decisionChanged) await submitTag(data.id, tag, amount)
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
    const myReview = data.details.reviews.find(
        (r) => r.reviewerId === data.myId,
    )
    const myLegacyScore = readRubric(myReview).score
    const fullName = [reg.firstName, reg.lastName].filter(Boolean).join(" ")
    const referral = referralLines(data.details.referral)
    const names = new Map(data.staff.map((u) => [u.userId, u.name]))
    const reviewers = reviewerRows(data.reviewers, names, data.myId)
    const assigned = new Set(reviewers.map((r) => r.reviewerId))
    const isAdmin = hasAdminAccess(data.myRoles)
    // Once grades are finalized (locked), every admin sees the AI score
    const showAi = isAdmin && (data.details.locked || isScoredReview(myReview))
    const preview = localPreviewEnabled()
    const finalizedForStaff = data.details.locked && !isAdmin
    const readOnly = preview || finalizedForStaff
    const tagLocked = readOnly || isTagLocked(data.lock, isAdmin)
    const canEditTag = !tagLocked && (isAdmin || data.tag === "IN_REVIEW")
    const gradesLocked = readOnly || data.lock !== undefined
    // Notes are saved with the reviewer's grades, so they need a scored rubric once those lock.
    const notesLocked =
        readOnly ||
        (data.lock !== undefined &&
            (data.lock.state !== "sent" ||
                readRubric(myReview).technical === null))
    const addable = isAdmin
        ? assignableReviewers(data.staff, assigned, data.myId)
        : []

    return (
        <div className={styles.page}>
            <div className={styles.topBar}>
                <Link href="/admissions" className={styles.back}>
                    ← All applicants
                </Link>
            </div>
            {localPreviewEnabled() ? (
                <p className={styles.muted} role="status">
                    Local preview with sample data. Actions are disabled.
                </p>
            ) : null}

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
                            <div className={styles.pills}>
                                <span className={styles.tagStatus}>
                                    <TagPill tag={data.tag} dot />
                                    {canEditTag ? (
                                        <button
                                            type="button"
                                            className={styles.button}
                                            onClick={showTagPicker}
                                        >
                                            Change tag
                                        </button>
                                    ) : null}
                                </span>
                                {gradedBy(data.reviewers, data.myId) ? (
                                    <span
                                        className={styles.graded}
                                        title="You have scored this application"
                                    >
                                        Graded by you
                                    </span>
                                ) : null}
                                {data.track ? (
                                    <TrackPill track={data.track} dot />
                                ) : null}
                            </div>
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
                            {isAdmin && (
                                <div>
                                    <dt>Rubric average</dt>
                                    <dd>{formatHumanTotal(data.humanTotal)}</dd>
                                </div>
                            )}
                            {isAdmin && (
                                <div>
                                    <dt title="30% AI and 70% normalized technical and passion scores, excluding boosters">
                                        Final grade
                                    </dt>
                                    <dd>
                                        {finalGradeText(
                                            data.details.finalGrade,
                                        )}
                                        {data.details.locked && (
                                            <span className={styles.lockedPill}>
                                                Locked
                                            </span>
                                        )}
                                    </dd>
                                </div>
                            )}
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

                    <section
                        className={`${styles.card} ${styles.answers}`}
                        aria-labelledby="written-answers"
                        tabIndex={0}
                    >
                        <h2 className={styles.cardTitle} id="written-answers">
                            WRITTEN ANSWERS
                        </h2>
                        {applicationQuestions.map(({ key, title }) => {
                            const text = reg[key]
                            if (
                                !text &&
                                (key === "hardwareInterest" ||
                                    key === "firstHackathonReason")
                            )
                                return null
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
                    </section>
                </section>

                <aside className={styles.side}>
                    <DecisionCard
                        tag={tag}
                        savedTag={data.tag}
                        reimbursement={reimbursement}
                        reimbursementCap={data.reimbursementCap}
                        requestedTravel={
                            data.registration.requestTravelReimbursement
                        }
                        residence={[
                            data.registration.state,
                            data.registration.country,
                        ]
                            .filter(Boolean)
                            .join(", ")}
                        reviewers={reviewers}
                        reviewerScores={data.reviewerScores}
                        addable={addable}
                        isAdmin={isAdmin}
                        myId={data.myId}
                        notes={notes}
                        saving={saving}
                        busy={busy || localPreviewEnabled()}
                        onTag={(next) => {
                            setSaveError(null)
                            if (
                                next === "ADMITTED_REIMBURSED" &&
                                next !== tag
                            ) {
                                setReimbursement(
                                    suggestedReimbursement(
                                        reimbursement,
                                        data.registration
                                            .requestTravelReimbursement,
                                        data.reimbursementCap,
                                    ),
                                )
                            }
                            setTag(next)
                        }}
                        onReimbursement={(value) => {
                            setSaveError(null)
                            setReimbursement(value)
                        }}
                        onAddReviewer={(rid) =>
                            changeReviewer(() => addReviewer(data.id, rid))
                        }
                        onRemoveReviewer={(rid) =>
                            changeReviewer(() => removeReviewer(data.id, rid))
                        }
                        showLockNote={
                            data.lock !== undefined || finalizedForStaff
                        }
                        tagLocked={tagLocked}
                        gradesLocked={gradesLocked}
                        notesLocked={notesLocked}
                        onNotes={(value) => {
                            setReviewChanged(true)
                            setNotes(value)
                        }}
                        onSave={onSave}
                    >
                        {finalizedForStaff ? (
                            <p
                                id="lock-note"
                                className={styles.lockNote}
                                role="status"
                            >
                                Grades are finalized. This review is read-only.
                            </p>
                        ) : (
                            data.lock && (
                                <p
                                    id="lock-note"
                                    className={styles.lockNote}
                                    role="status"
                                >
                                    {lockReason(data.lock, isAdmin)}
                                </p>
                            )
                        )}
                        <ScoreCard
                            aiScore={showAi ? data.details.aiScore : null}
                            aiReasons={showAi ? data.details.aiReasons : []}
                            aiGradedAt={showAi ? data.details.aiGradedAt : null}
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
                            disabled={saving || gradesLocked}
                            onTechnical={(value) => {
                                setReviewChanged(true)
                                setTechnical(value)
                            }}
                            onPassion={(value) => {
                                setReviewChanged(true)
                                setPassion(value)
                            }}
                            onBooster={(key, on) => {
                                setReviewChanged(true)
                                setBoosters((prev) => ({ ...prev, [key]: on }))
                            }}
                        />
                    </DecisionCard>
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
