"use client"

import { Alert } from "@mui/material"
import { useCallback, useEffect, useState } from "react"
import Loading from "@/components/Loading"
import { useRoles } from "@/util/api-client"
import { loadSeasons } from "./api"
import MyProfile from "./MyProfile"
import StaffDirectory from "./StaffDirectory"
import styles from "./style.module.scss"

export default function StaffPage() {
    const roles = useRoles()
    const [years, setYears] = useState<number[]>([])
    const [error, setError] = useState<string | null>(null)
    // Counts saves, so that both sections show a change made in either
    const [version, setVersion] = useState(0)
    const reload = useCallback(() => setVersion((current) => current + 1), [])

    useEffect(() => {
        loadSeasons()
            .then(setYears)
            .catch((caught: Error) => setError(caught.message))
    }, [])

    if (error) {
        return (
            <Alert severity="error">Could not load the seasons. {error}</Alert>
        )
    }
    if (roles.length === 0 || years.length === 0) return <Loading />

    return (
        <div className={styles.page}>
            <h1>Staff</h1>
            {roles.includes("STAFF") && (
                <MyProfile year={years[0]} version={version} onSaved={reload} />
            )}
            {roles.includes("ADMIN") && (
                <StaffDirectory
                    years={years}
                    version={version}
                    onChanged={reload}
                />
            )}
        </div>
    )
}
