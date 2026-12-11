"use client"

import type { Role } from "@/generated"
import { hasAdminAccess } from "@/util/staff-access"
import { useEffect, useState } from "react"
import { errorMessage } from "../admissions/review/api"
import { loadMe } from "./api"
import { EmailReferrals } from "./EmailReferrals"
import { ReferralLinks } from "./ReferralLinks"
import styles from "./style.module.scss"

type Tab = "email" | "links"

export default function Referrals() {
    const [me, setMe] = useState<{ id: string; roles: Role[] } | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [tab, setTab] = useState<Tab>("email")

    useEffect(() => {
        let cancelled = false
        loadMe()
            .then((user) => {
                if (!cancelled) setMe(user)
            })
            .catch((e) => {
                if (!cancelled) setLoadError(errorMessage(e))
            })
        return () => {
            cancelled = true
        }
    }, [])

    if (loadError) {
        return (
            <div className={styles.page}>
                <p className={styles.error} role="alert">
                    {loadError}
                </p>
            </div>
        )
    }
    if (!me) {
        return (
            <div className={styles.page}>
                <p className={styles.muted}>Loading…</p>
            </div>
        )
    }

    const isAdmin = hasAdminAccess(me.roles)

    return (
        <div className={styles.page}>
            <div className={styles.header}>
                <h1 className={styles.title}>Referrals</h1>
            </div>

            {isAdmin ? (
                <div className={styles.tabs} role="tablist">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "email"}
                        className={styles.tab}
                        onClick={() => setTab("email")}
                    >
                        Referrals
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "links"}
                        className={styles.tab}
                        onClick={() => setTab("links")}
                    >
                        Links
                    </button>
                </div>
            ) : null}

            {tab === "links" && isAdmin ? (
                <ReferralLinks />
            ) : (
                <EmailReferrals myId={me.id} isAdmin={isAdmin} />
            )}
        </div>
    )
}
