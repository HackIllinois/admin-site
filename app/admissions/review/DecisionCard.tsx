import type { ApplicantTag, UserInfo } from "@/generated"
import { APPLICANT_TAGS, TAG_NOTE } from "@/util/applicant-tags"
import { canRemoveReviewer } from "@/util/review-decision"
import { reviewerChoiceLabel, type ReviewerRow } from "@/util/review-reviewers"
import { TagPill } from "./TagPill"
import styles from "./style.module.scss"

export const TAG_PICKER_ID = "tag-picker"

type Props = {
    children: React.ReactNode
    tag: ApplicantTag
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
    readOnly: boolean
    onCancel?: () => void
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
    const disabled = props.saving || props.busy || props.readOnly

    return (
        <>
            <div className={styles.reviewTools}>
                {props.children}
                {props.isAdmin && (
                    <div className={styles.card}>
                        <AdminDecision {...props} />
                    </div>
                )}
            </div>
            <div className={styles.card}>
                <label className={styles.field}>
                    Internal notes
                    <textarea
                        rows={3}
                        value={props.notes}
                        disabled={disabled}
                        placeholder="Notes for this review"
                        onChange={(e) => props.onNotes(e.target.value)}
                    />
                </label>

                <button
                    type="button"
                    className={styles.save}
                    disabled={disabled}
                    onClick={props.onSave}
                >
                    {props.saving
                        ? "Saving…"
                        : props.onCancel
                          ? "Save correction"
                          : "Save & next applicant"}
                </button>
                {props.onCancel && (
                    <button
                        type="button"
                        className={styles.button}
                        disabled={props.saving}
                        onClick={props.onCancel}
                    >
                        Cancel correction
                    </button>
                )}
            </div>
        </>
    )
}

function AdminDecision(props: Props) {
    const canAssign = !props.readOnly && !props.onCancel
    const disabled = props.saving || props.busy || props.readOnly
    return (
        <>
            <div
                id={TAG_PICKER_ID}
                role="group"
                aria-label="Change tag"
                tabIndex={-1}
                className={styles.tagPicker}
            >
                <h2 className={styles.cardTitle}>TAG</h2>
                <p id="tag-note" className={styles.tagNote}>
                    {TAG_NOTE}
                </p>
                <div
                    role="radiogroup"
                    aria-label="Tag"
                    aria-describedby="tag-note"
                    className={styles.stack}
                >
                    {APPLICANT_TAGS.map((t) => (
                        <button
                            key={t}
                            type="button"
                            role="radio"
                            aria-checked={props.tag === t}
                            aria-describedby="tag-note"
                            disabled={disabled}
                            className={styles.tagRow}
                            onClick={() => props.onTag(t)}
                        >
                            <span className={styles.radioDot} />
                            <TagPill tag={t} />
                        </button>
                    ))}
                </div>
            </div>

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
                                disabled || props.reimbursementCap == null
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
                                    disabled={disabled}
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
                            disabled={disabled}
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
