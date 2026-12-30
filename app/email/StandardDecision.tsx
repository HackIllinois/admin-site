import { useState } from "react"
import type { StandardDecisionPreview } from "@/generated"
import Chip from "./Chip"
import styles from "./style.module.scss"

export default function StandardDecision({
    preview,
}: {
    preview: StandardDecisionPreview | null
}) {
    const [versionId, setVersionId] = useState("")
    const versions = preview?.versions ?? []
    const shown = versions.find((v) => v.id === versionId) ?? versions[0]

    return (
        <div className={styles.standardDecision}>
            <p className={styles.editorHint}>
                Everyone gets the version for their decision, with their own
                details filled in. The previews use example details.
            </p>
            {shown && (
                <>
                    <div
                        role="group"
                        aria-label="Preview version"
                        className={styles.tagChips}
                    >
                        {versions.map(({ id, label, count }) => (
                            <Chip
                                key={id}
                                on={id === shown.id}
                                onClick={() => setVersionId(id)}
                            >
                                {label} ({count})
                            </Chip>
                        ))}
                    </div>
                    <p>
                        <strong>Subject:</strong> {shown.subject}
                    </p>
                    <iframe
                        className={styles.previewFrame}
                        srcDoc={shown.html}
                        sandbox=""
                        title={`Preview: ${shown.label}`}
                    />
                </>
            )}
        </div>
    )
}
