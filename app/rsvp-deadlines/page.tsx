"use client"
import React, { useEffect, useState } from "react"
import { AdmissionService, type RsvpSettings } from "@/generated"
import Loading from "@/components/Loading"
import { handleError } from "@/util/api-client"
import { centralToIso, isoToCentral } from "@/util/rsvp-deadlines"
import styles from "./style.module.scss"

const DEADLINES: {
    key: keyof RsvpSettings
    label: string
    hint: string
}[] = [
    {
        key: "priorityDeadline",
        label: "Priority",
        hint: "For hackers who applied by the priority registration deadline.",
    },
    {
        key: "regularDeadline",
        label: "Regular",
        hint: "For everyone else.",
    },
]

type Inputs = Record<keyof RsvpSettings, string>

const toInputs = (settings: RsvpSettings): Inputs => ({
    priorityDeadline: isoToCentral(settings.priorityDeadline),
    regularDeadline: isoToCentral(settings.regularDeadline),
})

const errorText = (err: unknown) =>
    err instanceof Error ? err.message : String(err)

export default function RsvpDeadlines() {
    const [saved, setSaved] = useState<Inputs | null>(null)
    const [inputs, setInputs] = useState<Inputs | null>(null)
    const [saving, setSaving] = useState(false)
    const [status, setStatus] = useState("")
    const [error, setError] = useState("")

    const show = (settings: RsvpSettings) => {
        setSaved(toInputs(settings))
        setInputs(toInputs(settings))
    }

    useEffect(() => {
        AdmissionService.getAdmissionRsvpSettings()
            .then((result) => show(handleError(result)))
            .catch((err) =>
                setError(`Could not load deadlines: ${errorText(err)}`),
            )
    }, [])

    if (!inputs || !saved)
        return error ? (
            <div className={styles.container}>
                <p className={styles.errorMessage} role="alert">
                    {error}
                </p>
            </div>
        ) : (
            <Loading />
        )

    const changed = DEADLINES.some(({ key }) => inputs[key] !== saved[key])

    const save = async (event: React.FormEvent) => {
        event.preventDefault()
        setSaving(true)
        setStatus("")
        setError("")
        try {
            show(
                handleError(
                    await AdmissionService.putAdmissionRsvpSettings({
                        body: {
                            priorityDeadline: centralToIso(
                                inputs.priorityDeadline,
                            ),
                            regularDeadline: centralToIso(
                                inputs.regularDeadline,
                            ),
                        },
                    }),
                ),
            )
            setStatus("Deadlines saved.")
        } catch (err) {
            setError(`Could not save deadlines: ${errorText(err)}`)
        } finally {
            setSaving(false)
        }
    }

    return (
        <div className={styles.container}>
            <h1>RSVP Deadlines</h1>
            <form className={styles.card} onSubmit={save}>
                <p>
                    All times are Central. Hackers can&apos;t accept their spot
                    after their deadline, but they can still decline. A deadline
                    that passed before someone got their decision email
                    doesn&apos;t apply to them.
                </p>
                {DEADLINES.map(({ key, label, hint }) => (
                    <div key={key} className={styles.field}>
                        <label htmlFor={key}>{label}</label>
                        <span id={`${key}-hint`}>
                            {hint}
                            {!inputs[key] && " No deadline is set."}
                        </span>
                        <div className={styles.inputRow}>
                            <input
                                id={key}
                                type="datetime-local"
                                aria-describedby={`${key}-hint`}
                                value={inputs[key]}
                                disabled={saving}
                                onChange={(event) => {
                                    setInputs({
                                        ...inputs,
                                        [key]: event.target.value,
                                    })
                                    setStatus("")
                                }}
                            />
                            <button
                                type="button"
                                aria-label={`Remove ${label.toLowerCase()} deadline`}
                                disabled={saving || !inputs[key]}
                                onClick={() => {
                                    setInputs({ ...inputs, [key]: "" })
                                    setStatus("")
                                }}
                            >
                                Remove
                            </button>
                        </div>
                    </div>
                ))}
                <button
                    type="submit"
                    className={styles.save}
                    disabled={saving || !changed}
                >
                    {saving ? "Saving…" : "Save"}
                </button>
                {error && (
                    <p className={styles.errorMessage} role="alert">
                        {error}
                    </p>
                )}
                <p role="status">{status}</p>
            </form>
        </div>
    )
}
