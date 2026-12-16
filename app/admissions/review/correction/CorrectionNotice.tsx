import { useState } from "react"
import type { ReviewData } from "../api"
import styles from "../style.module.scss"

type Props = {
    lock: NonNullable<ReviewData["lock"]>
    admin: boolean
    activeReason: string | null
    saved: boolean
    onEdit: (reason: string) => void
}

export function CorrectionNotice({
    lock,
    admin,
    activeReason,
    saved,
    onEdit,
}: Props) {
    const [reason, setReason] = useState("")
    return (
        <section className={styles.card} aria-label="Decision email">
            <strong role="status">
                {lock.state === "unknown"
                    ? "Could not verify the decision. Reload before editing."
                    : lock.state === "sending"
                      ? "Email in progress. This application is read-only."
                      : activeReason
                        ? "One-time correction"
                        : saved
                          ? "Correction saved. Application locked again."
                          : "Decision emailed. This application is locked."}
            </strong>
            {admin &&
                lock.state === "sent" &&
                (activeReason ? (
                    <p className={styles.small}>
                        Reason for this correction — {activeReason}. Saving
                        records your change without sending another email.
                    </p>
                ) : (
                    <>
                        <label className={styles.field}>
                            Reason for correction
                            <textarea
                                maxLength={500}
                                rows={2}
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                            />
                        </label>
                        <button
                            type="button"
                            className={styles.button}
                            disabled={!reason.trim()}
                            onClick={() => {
                                onEdit(reason.trim())
                                setReason("")
                            }}
                        >
                            Edit once
                        </button>
                    </>
                ))}
        </section>
    )
}
