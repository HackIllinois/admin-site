import type { ApplicantTag, UserInfo } from "@/generated"
import { APPLICANT_TAGS } from "@/util/applicant-tags"
import { canRemoveReviewer } from "@/util/review-decision"
import { reviewerChoiceLabel, type ReviewerRow } from "@/util/review-reviewers"
import { TagPill } from "./TagPill"
import styles from "./style.module.scss"

type Props = {
    tag: ApplicantTag
    reimbursement: string
    reviewers: ReviewerRow[]
    addable: UserInfo[]
    myId: string
    canManageReviewers: boolean
    notes: string
    saving: boolean
    busy: boolean
    // Grades are finalized and only admins can change them
    locked: boolean
    onTag: (tag: ApplicantTag) => void
    onReimbursement: (value: string) => void
    onAddReviewer: (reviewerId: string) => void
    onRemoveReviewer: (reviewerId: string) => void
    onNotes: (value: string) => void
    onSave: () => void
}

export function DecisionCard(props: Props) {
    const disabled = props.saving || props.busy
    // Reviewer changes stay available to admins, who are never locked out
    const editDisabled = props.saving || props.locked

    return (
        <div className={styles.card}>
            <h2 className={styles.cardTitle}>DECISION</h2>
            <div role="radiogroup" aria-label="Tag" className={styles.stack}>
                {APPLICANT_TAGS.map((t) => (
                    <button
                        key={t}
                        type="button"
                        role="radio"
                        aria-checked={props.tag === t}
                        disabled={editDisabled}
                        className={styles.tagRow}
                        onClick={() => props.onTag(t)}
                    >
                        <span className={styles.radioDot} />
                        <TagPill tag={t} />
                    </button>
                ))}
            </div>

            {props.tag === "ADMITTED_REIMBURSED" ? (
                <label className={styles.field}>
                    Travel reimbursement
                    <span className={styles.money}>
                        <span>$</span>
                        <input
                            type="number"
                            min={0}
                            value={props.reimbursement}
                            disabled={editDisabled}
                            onChange={(e) =>
                                props.onReimbursement(e.target.value)
                            }
                        />
                    </span>
                </label>
            ) : null}

            <div className={styles.field}>
                <span>Reviewers</span>
                <div className={styles.chips}>
                    {props.reviewers.map((r) => (
                        <span key={r.reviewerId} className={styles.chip}>
                            {r.name}
                            {r.isMe ? " (you)" : ""}
                            <span
                                className={`${styles.chipStatus} ${r.scored ? styles.done : ""}`}
                            >
                                {r.status}
                            </span>
                            {props.canManageReviewers &&
                            canRemoveReviewer(r.scored) ? (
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
                    {props.canManageReviewers ? (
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
                    ) : null}
                </div>
            </div>

            <label className={styles.field}>
                Internal notes
                <textarea
                    rows={3}
                    value={props.notes}
                    disabled={editDisabled}
                    placeholder="Only staff see this"
                    onChange={(e) => props.onNotes(e.target.value)}
                />
            </label>

            {props.locked ? (
                <p className={styles.lockedNote} role="note">
                    Grades are finalized. Only admins can change this
                    applicant&apos;s scores or tag.
                </p>
            ) : null}

            <button
                type="button"
                className={styles.save}
                disabled={disabled || props.locked}
                onClick={props.onSave}
            >
                {props.saving ? "Saving…" : "Save & next applicant"}
            </button>
        </div>
    )
}
