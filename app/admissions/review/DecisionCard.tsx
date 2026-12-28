import type { ApplicantTag, UserInfo } from "@/generated"
import { APPLICANT_TAGS, TAG_NOTE } from "@/util/applicant-tags"
import { canSetTag } from "@/util/admissions/tag-rules"
import { canRemoveReviewer } from "@/util/review-decision"
import { reviewerChoiceLabel, type ReviewerRow } from "@/util/review-reviewers"
import { TagPill } from "./TagPill"
import styles from "./style.module.scss"

export const TAG_PICKER_ID = "tag-picker"

type Props = {
    children: React.ReactNode
    tag: ApplicantTag
    savedTag: ApplicantTag
    reimbursement: string
    reimbursementCap?: number | null
    requestedTravel?: boolean
    residence: string
    reviewers: ReviewerRow[]
    reviewerScores: ReadonlyMap<string, number>
    addable: UserInfo[]
    isAdmin: boolean
    myId: string
    notes: string
    // The page shows the lock reason instead of the tag note
    showLockNote: boolean
    // Grades, tag and notes lock separately once a decision email goes out
    tagLocked: boolean
    gradesLocked: boolean
    notesLocked: boolean
    saving: boolean
    busy: boolean
    onTag: (tag: ApplicantTag) => void
    onReimbursement: (value: string) => void
    onAddReviewer: (reviewerId: string) => void
    onRemoveReviewer: (reviewerId: string) => void
    onNotes: (value: string) => void
    onSave: () => void
}

function formatZScore(score: number | undefined) {
    if (score === undefined) return "—"
    return (score > 0 ? "+" : "") + score.toFixed(2)
}

export function DecisionCard(props: Props) {
    const waiting = props.saving || props.busy

    return (
        <>
            <div className={styles.reviewTools}>
                {props.children}
                <div className={styles.card}>
                    <TagPicker {...props} />
                    {props.isAdmin && <AdminDecision {...props} />}
                </div>
            </div>
            <div className={styles.card}>
                <label className={styles.field}>
                    Internal notes
                    <textarea
                        rows={3}
                        value={props.notes}
                        disabled={waiting || props.notesLocked}
                        placeholder="Notes for this review"
                        onChange={(e) => props.onNotes(e.target.value)}
                    />
                </label>

                <button
                    type="button"
                    className={styles.save}
                    disabled={waiting || (props.tagLocked && props.notesLocked)}
                    onClick={props.onSave}
                >
                    {props.saving ? "Saving…" : "Save & next applicant"}
                </button>
            </div>
        </>
    )
}

function TagPicker(props: Props) {
    return (
        <div
            id={TAG_PICKER_ID}
            role="group"
            aria-label="Change tag"
            tabIndex={-1}
            className={styles.tagPicker}
        >
            <h2 className={styles.cardTitle}>TAG</h2>
            {!props.showLockNote && (
                <p id="tag-note" className={styles.tagNote}>
                    {TAG_NOTE}
                </p>
            )}
            <div
                role="radiogroup"
                aria-label="Tag"
                aria-describedby={props.showLockNote ? "lock-note" : "tag-note"}
                className={styles.stack}
            >
                {APPLICANT_TAGS.map((t) => {
                    const allowed = canSetTag(props.isAdmin, props.savedTag, t)
                    return (
                        <button
                            key={t}
                            type="button"
                            role="radio"
                            aria-checked={props.tag === t}
                            disabled={
                                props.saving ||
                                props.busy ||
                                props.tagLocked ||
                                !allowed
                            }
                            className={styles.tagRow}
                            onClick={() => props.onTag(t)}
                        >
                            <span className={styles.radioDot} />
                            <TagPill tag={t} />
                            {!allowed && !props.tagLocked && (
                                <span className={styles.adminOnly}>
                                    Admin only
                                </span>
                            )}
                        </button>
                    )
                })}
            </div>
        </div>
    )
}

function AdminDecision(props: Props) {
    const waiting = props.saving || props.busy
    const canAssign = !props.gradesLocked
    return (
        <>
            {props.tag === "ADMITTED_REIMBURSED" ? (
                <label className={styles.field}>
                    Travel reimbursement
                    <span className={styles.money}>
                        <span>$</span>
                        <input
                            type="number"
                            min={0.01}
                            step="any"
                            max={props.reimbursementCap ?? undefined}
                            value={props.reimbursement}
                            disabled={
                                waiting ||
                                props.tagLocked ||
                                props.reimbursementCap == null
                            }
                            aria-describedby="travel-cap"
                            onChange={(e) =>
                                props.onReimbursement(e.target.value)
                            }
                        />
                    </span>
                    <span id="travel-cap" className={styles.small}>
                        {props.reimbursementCap === undefined
                            ? "Travel cap unavailable. Reload before saving a reimbursement."
                            : props.reimbursementCap === null
                              ? `Check the applicant’s residence${props.residence ? " (" + props.residence + ")" : ""}. No Travel cap matches.`
                              : `${props.requestedTravel ? "" : "Travel was not requested. "}Up to $${props.reimbursementCap} for ${props.residence}. You can enter a lower amount.`}
                    </span>
                </label>
            ) : null}

            <div className={styles.field}>
                <span>Reviewers</span>
                <details className={styles.small}>
                    <summary>How to read reviewer z-scores</summary>A positive
                    z-score means the reviewer rated this application above
                    their usual average. It uses technical and passion ratings
                    for this event, without boosters. A dash means the review is
                    incomplete, there are fewer than 10 completed reviews, or
                    the totals are all the same. This comparison does not change
                    scores or rankings.
                </details>
                <div className={styles.chips}>
                    {props.reviewers.map((r) => (
                        <span key={r.reviewerId} className={styles.chip}>
                            {r.name}
                            {r.isMe ? " (you)" : ""}
                            <span
                                className={`${styles.chipStatus} ${r.scored ? styles.done : ""}`}
                            >
                                {r.status} · z{" "}
                                {formatZScore(
                                    props.reviewerScores.get(r.reviewerId),
                                )}
                            </span>
                            {canAssign && canRemoveReviewer(r.scored) ? (
                                <button
                                    type="button"
                                    className={styles.chipRemove}
                                    aria-label={`Remove ${r.name}`}
                                    disabled={waiting}
                                    onClick={() =>
                                        props.onRemoveReviewer(r.reviewerId)
                                    }
                                >
                                    ×
                                </button>
                            ) : (
                                <span style={{ width: 8 }} />
                            )}
                        </span>
                    ))}
                    {canAssign && (
                        <select
                            aria-label="Add reviewer"
                            className={styles.addReviewer}
                            disabled={waiting}
                            value=""
                            onChange={(e) => {
                                if (e.target.value) {
                                    props.onAddReviewer(e.target.value)
                                }
                            }}
                        >
                            <option value="">+ Add reviewer</option>
                            {props.addable.map((u) => (
                                <option key={u.userId} value={u.userId}>
                                    {reviewerChoiceLabel(u, props.myId)}
                                </option>
                            ))}
                        </select>
                    )}
                </div>
            </div>
        </>
    )
}
