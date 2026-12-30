import { Avatar, Button } from "@mui/material"
import { useId, useState } from "react"
import { UPLOADS, uploadProblem, type UploadKind } from "@/util/staff-profile"
import styles from "./style.module.scss"

export default function FileField({
    kind,
    label,
    hint,
    file,
    preview,
    saved,
    disabled,
    onChoose,
}: {
    kind: UploadKind
    label: string
    hint: string
    file: File | null
    /** Url of the picture to show beside the label */
    preview?: string
    saved: boolean
    disabled: boolean
    onChoose: (file: File) => void
}) {
    const id = useId()
    const [problem, setProblem] = useState<string | null>(null)
    const { accept } = UPLOADS[kind]
    const status = file?.name ?? (saved ? "Uploaded" : "No file chosen")

    return (
        <div className={styles.fileField}>
            {preview && (
                <Avatar src={preview} alt="" sx={{ width: 56, height: 56 }} />
            )}
            <div className={styles.fileText}>
                <strong>{label}</strong>
                <span className={styles.fileStatus}>{status}</span>
                <p>{hint}</p>
                {problem && (
                    <p role="alert" className={styles.problem}>
                        {problem}
                    </p>
                )}
            </div>
            <Button component="label" variant="outlined" disabled={disabled}>
                {file || saved ? "Replace" : "Choose file"}
                <input
                    id={id}
                    type="file"
                    aria-label={label}
                    accept={accept}
                    className={styles.hiddenInput}
                    onChange={(event) => {
                        const chosen = event.target.files?.[0]
                        // Lets the same file be chosen again
                        event.target.value = ""
                        if (!chosen) return
                        const found = uploadProblem(kind, chosen)
                        setProblem(found)
                        if (!found) onChoose(chosen)
                    }}
                />
            </Button>
        </div>
    )
}
