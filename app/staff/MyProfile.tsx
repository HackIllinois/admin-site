"use client"

import { Alert, Button, Skeleton } from "@mui/material"
import dynamic from "next/dynamic"
import { useCallback, useEffect, useState } from "react"
import type { StaffInfo } from "@/generated"
import { staffName, staffTitle } from "@/util/staff-profile"
import { loadMyProfile } from "./api"
import StaffAvatar from "./StaffAvatar"
import styles from "./style.module.scss"

// Loaded when first opened, since it includes every school
const StaffProfileDialog = dynamic(() => import("./StaffProfileDialog"))

export default function MyProfile({
    year,
    version,
    onSaved,
}: {
    year: number
    /** Changes when profiles were edited elsewhere on the page */
    version: number
    onSaved: () => void
}) {
    // undefined while loading, null when there is no profile yet
    const [profile, setProfile] = useState<StaffInfo | null>()
    const [error, setError] = useState<string | null>(null)
    const [editing, setEditing] = useState(false)

    const load = useCallback(
        () =>
            loadMyProfile()
                .then((mine) => {
                    setProfile(mine)
                    setError(null)
                })
                .catch((caught: Error) => setError(caught.message)),
        [],
    )
    useEffect(() => {
        load()
    }, [load, version])

    if (error) {
        return (
            <Alert
                severity="error"
                action={<Button onClick={load}>Retry</Button>}
            >
                Could not load your profile. {error}
            </Alert>
        )
    }
    if (profile === undefined) {
        return <Skeleton variant="rounded" height={104} />
    }

    return (
        <section className={styles.card} aria-label="Your profile">
            {profile && <StaffAvatar staff={profile} size={64} />}
            <div className={styles.cardText}>
                {profile ? (
                    <>
                        <h2>{staffName(profile)}</h2>
                        <p>
                            {profile.team
                                ? `${staffTitle(profile)}, ${year}`
                                : `No ${year} team yet. You'll show up on the team page and in the resume book once an admin assigns one.`}
                        </p>
                        <p>{profile.funFact}</p>
                    </>
                ) : (
                    <>
                        <h2>You don&apos;t have a {year} profile yet</h2>
                        <p>
                            Once an admin assigns your team, it puts you on the
                            public team page and in the resume book. Have a
                            photo and a PDF resume ready.
                        </p>
                    </>
                )}
            </div>
            <Button
                variant={profile ? "outlined" : "contained"}
                onClick={() => setEditing(true)}
            >
                {profile ? "Edit my profile" : "Create my profile"}
            </Button>
            {editing && (
                <StaffProfileDialog
                    self
                    year={year}
                    currentYear={year}
                    profile={profile}
                    onClose={() => setEditing(false)}
                    onSaved={() => {
                        setEditing(false)
                        onSaved()
                    }}
                />
            )}
        </section>
    )
}
