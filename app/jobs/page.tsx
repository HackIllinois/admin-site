"use client"

import Loading from "@/components/Loading"
import {
    AuthService,
    JobPosting,
    JobPostingCreateRequest,
    JobPostingMongoId,
    JobService,
} from "@/generated"
import { handleError } from "@/util/api-client"
import { faPlus, faSync } from "@fortawesome/free-solid-svg-icons"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { useCallback, useEffect, useRef, useState } from "react"
import JobPostingModal from "./JobPostingModal"
import styles from "./style.module.scss"

const listRequestTimeout = 8000

export default function Jobs() {
    const [list, setList] = useState<{
        postings: JobPosting[] | null
        isAdmin: boolean
        notice?: string
    } | null>(null)
    const listRequest = useRef<AbortController | null>(null)
    const [editingPosting, setEditingPosting] =
        useState<Partial<JobPosting> | null>(null)
    const [isSaving, setIsSaving] = useState(false)

    const fetchPostings = useCallback(async () => {
        listRequest.current?.abort()
        const request = new AbortController()
        listRequest.current = request
        const { signal } = request
        setList(null)
        setEditingPosting(null)

        // Give both permission checks one deadline before falling back to public postings.
        const permissionRequest = new AbortController()
        const abortPermissions = () => permissionRequest.abort()
        signal.addEventListener("abort", abortPermissions, { once: true })
        const permissionTimeout = setTimeout(
            abortPermissions,
            listRequestTimeout,
        )
        const roleResult = await AuthService.getAuthRoles({
            signal: permissionRequest.signal,
        }).catch(() => null)
        const roles = roleResult?.data?.roles
        const hasRoles = Array.isArray(roles)
        const canManage = hasRoles && roles.includes("ADMIN")
        const adminList =
            canManage && !permissionRequest.signal.aborted
                ? await JobService.getJobAdmin({
                      signal: permissionRequest.signal,
                  }).catch(() => null)
                : null
        clearTimeout(permissionTimeout)
        signal.removeEventListener("abort", abortPermissions)
        if (signal.aborted) return

        if (Array.isArray(adminList?.data)) {
            setList({ postings: adminList.data, isAdmin: true })
            return
        }

        let notice =
            "Administrator access is required to create, edit, or delete postings."
        if (canManage) {
            notice =
                adminList?.response.status === 403
                    ? "Administrator access could not be verified. Sign in again to refresh your access."
                    : "The administrator list couldn’t be loaded. Job editing is temporarily unavailable."
        } else if (!hasRoles) {
            notice =
                "Administrator access could not be verified. Job editing is temporarily unavailable."
        }

        const publicTimeout = setTimeout(
            () => request.abort(),
            listRequestTimeout,
        )
        const publicList = await JobService.getJob({ signal }).catch(() => null)
        clearTimeout(publicTimeout)
        if (listRequest.current === request) {
            setList({
                postings: Array.isArray(publicList?.data)
                    ? publicList.data
                    : null,
                isAdmin: false,
                notice,
            })
        }
    }, [])

    useEffect(() => {
        fetchPostings()
        return () => {
            listRequest.current?.abort()
            listRequest.current = null
        }
    }, [fetchPostings])

    const savePosting = async (
        postingId: JobPostingMongoId | undefined,
        posting: JobPostingCreateRequest,
    ) => {
        setIsSaving(true)
        try {
            const result = postingId
                ? await JobService.putJobById({
                      path: { id: postingId },
                      body: posting,
                  })
                : await JobService.postJob({ body: posting })

            handleError(result)
            setEditingPosting(null)
            await fetchPostings()
        } catch (error) {
            console.error("Failed to save job posting:", error)
        } finally {
            setIsSaving(false)
        }
    }

    const deletePosting = async (postingId: JobPostingMongoId) => {
        if (!window.confirm("Delete this job posting?")) return

        setIsSaving(true)
        try {
            const result = await JobService.deleteJobById({
                path: { id: postingId },
            })
            handleError(result)
            setEditingPosting(null)
            await fetchPostings()
        } catch (error) {
            console.error("Failed to delete job posting:", error)
        } finally {
            setIsSaving(false)
        }
    }

    if (!list) return <Loading />
    const { postings, isAdmin, notice } = list

    return (
        <div className={styles.container}>
            <header className={styles.header}>
                <div>
                    <h1>Job Postings</h1>
                    <p>Manage opportunities shown on the info site.</p>
                </div>
                <div className={styles.headerActions}>
                    <button
                        className={styles.secondaryButton}
                        onClick={fetchPostings}
                        aria-label="Refresh job postings"
                    >
                        <FontAwesomeIcon icon={faSync} />
                        Refresh
                    </button>
                    {isAdmin && (
                        <button
                            className={styles.primaryButton}
                            onClick={() => setEditingPosting({})}
                        >
                            <FontAwesomeIcon icon={faPlus} />
                            Add posting
                        </button>
                    )}
                </div>
            </header>

            {notice && (
                <div className={styles.notice} role="status">
                    {notice}
                </div>
            )}

            {postings === null ? (
                <div className={styles.empty} role="alert">
                    Job postings couldn’t be loaded. Select Refresh to try
                    again.
                </div>
            ) : postings.length === 0 ? (
                <div className={styles.empty}>No job postings found.</div>
            ) : (
                <div className={styles.list}>
                    {postings.map((posting) => (
                        <article className={styles.card} key={posting._id}>
                            <div className={styles.logoContainer}>
                                {/* Logo domains are supplied dynamically by admins. */}
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={posting.logoUrl}
                                    alt={`${posting.companyName} logo`}
                                />
                            </div>
                            <div className={styles.details}>
                                <h2>{posting.jobTitle}</h2>
                                <div className={styles.companyName}>
                                    {posting.companyName}
                                </div>
                                {posting.expiresOn && (
                                    <p>Expiration date: {posting.expiresOn}</p>
                                )}
                                <p>{posting.jobDescription}</p>
                                <a
                                    href={posting.applicationUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    View application
                                </a>
                            </div>
                            {isAdmin && (
                                <button
                                    className={styles.editButton}
                                    onClick={() => setEditingPosting(posting)}
                                >
                                    Edit
                                </button>
                            )}
                        </article>
                    ))}
                </div>
            )}

            {isAdmin && editingPosting && (
                <JobPostingModal
                    posting={editingPosting}
                    isSaving={isSaving}
                    onClose={() => setEditingPosting(null)}
                    onSave={savePosting}
                    onDelete={deletePosting}
                />
            )}
        </div>
    )
}
