"use client"

import { Skeleton } from "@mui/material"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { AdmissionService, RegistrationService } from "@/generated"
import { tagLabel, tagStyle, APPLICANT_TAGS } from "@/util/applicant-tags"
import {
    APPLICANT_TRACKS,
    trackLabel,
    trackStyle,
} from "@/util/applicant-tracks"
import {
    computeStats,
    filterApplicants,
    highlightParts,
    reviewerNames,
    reviewerOptions,
    schoolOptions,
    tagCounts,
    trackCounts,
    withTracks,
    TagFilter,
    TrackFilter,
    BoosterFilter,
    ApplicantListRow,
    BOOSTER_FILTERS,
    aiScoreText,
} from "@/util/admissions-list"
import styles from "./style.module.scss"
import { localPreviewEnabled } from "@/util/local-preview"
import { admissionsPreviewApplicants } from "@/util/admissions-preview"

type LoadState =
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; rows: ApplicantListRow[] }

const TAG_FILTERS: TagFilter[] = ["all", ...APPLICANT_TAGS]
const TRACK_FILTERS: TrackFilter[] = ["all", ...APPLICANT_TRACKS]

// Track tags are a bonus: if their data can't load, show the list without them
async function loadTrackData() {
    try {
        const [registrations, decisions] = await Promise.all([
            RegistrationService.getRegistrationAllByType({
                path: { type: "submitted" },
            }),
            AdmissionService.getAdmissionRsvpStaff(),
        ])
        if (registrations.data && decisions.data)
            return {
                registrations: registrations.data,
                decisions: decisions.data,
            }
        console.error(
            "[admissions-list] track data failed",
            registrations.error ?? decisions.error,
        )
    } catch (error) {
        console.error("[admissions-list] track data threw", error)
    }
    return null
}

function scoreText(score: number | null): string {
    return score === null ? "—" : String(score)
}

function Highlight(props: { text: string; query: string }) {
    return (
        <>
            {highlightParts(props.text, props.query).map((part, i) =>
                part.match ? (
                    <mark key={i} className={styles.highlight}>
                        {part.text}
                    </mark>
                ) : (
                    part.text
                ),
            )}
        </>
    )
}

function StatCard(props: { label: string; value: number; total?: number }) {
    const percent =
        props.total && props.total > 0
            ? Math.round((props.value / props.total) * 100)
            : 0
    return (
        <div className={styles.statCard}>
            <div className={styles.statLabel}>{props.label}</div>
            <div className={styles.statValue}>
                {props.value}
                {props.total !== undefined && (
                    <span className={styles.statTotal}> / {props.total}</span>
                )}
            </div>
            {props.total !== undefined && (
                <div className={styles.bar}>
                    <div
                        className={styles.barFill}
                        style={{ width: `${percent}%` }}
                    />
                </div>
            )}
        </div>
    )
}

export default function Admissions() {
    const localPreview = localPreviewEnabled()
    const [state, setState] = useState<LoadState>({ status: "loading" })
    const [attempt, setAttempt] = useState(0)
    const [query, setQuery] = useState("")
    const [reviewer, setReviewer] = useState("all")
    const [tag, setTag] = useState<TagFilter>("all")
    const [school, setSchool] = useState("")
    const [boosters, setBoosters] = useState<BoosterFilter[]>([])
    const [track, setTrack] = useState<TrackFilter>("all")

    useEffect(() => {
        let cancelled = false
        setState({ status: "loading" })
        if (localPreview) {
            setState({ status: "ready", rows: admissionsPreviewApplicants })
            return () => {
                cancelled = true
            }
        }
        Promise.all([
            AdmissionService.getAdmissionApplicants(),
            loadTrackData(),
        ])
            .then(([result, trackData]) => {
                if (cancelled) return
                if (result.error || !result.data) {
                    console.error("[admissions-list] load failed", result.error)
                    setState({
                        status: "error",
                        message: "Could not load applicants.",
                    })
                    return
                }
                const rows = trackData
                    ? withTracks(
                          result.data,
                          trackData.registrations,
                          trackData.decisions,
                      )
                    : result.data
                setState({ status: "ready", rows })
            })
            .catch((error) => {
                if (cancelled) return
                console.error("[admissions-list] load threw", error)
                setState({
                    status: "error",
                    message: "Could not load applicants.",
                })
            })
        return () => {
            cancelled = true
        }
    }, [attempt, localPreview])

    const allRows = useMemo(
        () => (state.status === "ready" ? state.rows : []),
        [state],
    )
    const stats = useMemo(() => computeStats(allRows), [allRows])
    const options = useMemo(() => reviewerOptions(allRows), [allRows])
    const schools = useMemo(() => schoolOptions(allRows), [allRows])
    const counts = useMemo(
        () => tagCounts(allRows, reviewer),
        [allRows, reviewer],
    )
    const tracks = useMemo(
        () => trackCounts(allRows, reviewer),
        [allRows, reviewer],
    )
    const visible = useMemo(
        () =>
            filterApplicants(allRows, {
                query,
                reviewer,
                tag,
                school,
                boosters,
                track,
            }),
        [allRows, query, reviewer, tag, school, boosters, track],
    )

    const activeFilters = [
        query.trim() !== "",
        reviewer !== "all",
        school !== "",
        tag !== "all",
        track !== "all",
        boosters.length > 0,
    ].filter(Boolean).length

    const clearFilters = () => {
        setQuery("")
        setReviewer("all")
        setSchool("")
        setTag("all")
        setTrack("all")
        setBoosters([])
    }

    return (
        <div className={styles.admissions}>
            <div className={styles.header}>
                <h1 className={styles.title}>Admissions</h1>
                <div className={styles.actions}>
                    {localPreview ? (
                        <>
                            <span
                                className={`${styles.secondaryButton} ${styles.disabledAction}`}
                                aria-disabled="true"
                            >
                                Send email
                            </span>
                            <span
                                className={`${styles.primaryButton} ${styles.disabledAction}`}
                                aria-disabled="true"
                            >
                                Grade next applicant
                            </span>
                        </>
                    ) : (
                        <>
                            <Link
                                href="/email"
                                className={styles.secondaryButton}
                            >
                                <svg
                                    width="16"
                                    height="16"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    aria-hidden="true"
                                >
                                    <rect
                                        x="3"
                                        y="5"
                                        width="18"
                                        height="14"
                                        rx="2"
                                    />
                                    <path d="M3 7l9 6 9-6" />
                                </svg>
                                Send email
                            </Link>
                            <Link
                                href="/admissions/review"
                                className={styles.primaryButton}
                            >
                                Grade next applicant
                            </Link>
                        </>
                    )}
                </div>
            </div>

            {localPreview && (
                <p className={styles.previewNotice} role="status">
                    Local preview with sample data. Actions are disabled.
                </p>
            )}

            <div className={styles.stats}>
                <StatCard label="Applications" value={stats.total} />
                <StatCard
                    label="AI graded"
                    value={stats.aiGraded}
                    total={stats.total}
                />
                <StatCard
                    label="Checked by a person"
                    value={stats.checked}
                    total={stats.total}
                />
                <StatCard label="Score changed from AI" value={stats.edited} />
            </div>

            <section className={styles.filterPanel} aria-label="Filters">
                <div className={styles.filterTop}>
                    <label className={styles.search}>
                        <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden="true"
                        >
                            <circle cx="11" cy="11" r="7" />
                            <path d="M20 20l-3.5-3.5" />
                        </svg>
                        <span className={styles.srOnly}>Search applicants</span>
                        <input
                            type="search"
                            placeholder="Search by name, email or school…"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                        />
                    </label>
                    <label className={styles.select}>
                        <span className={styles.selectLabel}>Reviewer</span>
                        <select
                            value={reviewer}
                            onChange={(e) => setReviewer(e.target.value)}
                        >
                            {options.map((o) => (
                                <option key={o.value} value={o.value}>
                                    {o.label}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.select}>
                        <span className={styles.selectLabel}>School</span>
                        <select
                            value={school}
                            onChange={(e) => setSchool(e.target.value)}
                        >
                            {schools.map((option) => (
                                <option key={option.value} value={option.value}>
                                    {option.label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <div className={styles.filterRows}>
                    <div
                        role="group"
                        aria-labelledby="filter-decision"
                        className={styles.filterRow}
                    >
                        <span id="filter-decision" className={styles.rowLabel}>
                            Decision
                        </span>
                        <div className={styles.pills}>
                            {TAG_FILTERS.map((t) => (
                                <button
                                    key={t}
                                    type="button"
                                    aria-pressed={tag === t}
                                    className={styles.pill}
                                    onClick={() => setTag(t)}
                                >
                                    {t !== "all" && (
                                        <span
                                            className={styles.pillDot}
                                            style={{
                                                background: tagStyle(t).dot,
                                            }}
                                        />
                                    )}
                                    {t === "all" ? "All" : tagLabel(t)}
                                    <span className={styles.pillCount}>
                                        {counts[t]}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div
                        role="group"
                        aria-labelledby="filter-track"
                        className={styles.filterRow}
                    >
                        <span id="filter-track" className={styles.rowLabel}>
                            Track
                        </span>
                        <div className={styles.pills}>
                            {TRACK_FILTERS.map((t) => (
                                <button
                                    key={t}
                                    type="button"
                                    aria-pressed={track === t}
                                    className={styles.pill}
                                    onClick={() => setTrack(t)}
                                >
                                    {t !== "all" && t !== "unknown" && (
                                        <span
                                            className={styles.pillDot}
                                            style={{
                                                background: trackStyle(t).dot,
                                            }}
                                        />
                                    )}
                                    {t === "all"
                                        ? "All"
                                        : t === "unknown"
                                          ? "No track"
                                          : trackLabel(t)}
                                    <span className={styles.pillCount}>
                                        {tracks[t]}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div
                        role="group"
                        aria-labelledby="filter-boosters"
                        className={styles.filterRow}
                    >
                        <span id="filter-boosters" className={styles.rowLabel}>
                            Boosters
                        </span>
                        <div className={styles.pills}>
                            <button
                                type="button"
                                aria-pressed={boosters.length === 0}
                                className={styles.pill}
                                onClick={() => setBoosters([])}
                            >
                                Any
                            </button>
                            {BOOSTER_FILTERS.map((booster) => (
                                <button
                                    key={booster.value}
                                    type="button"
                                    aria-pressed={boosters.includes(
                                        booster.value,
                                    )}
                                    className={styles.pill}
                                    onClick={() =>
                                        setBoosters((selected) =>
                                            selected.includes(booster.value)
                                                ? selected.filter(
                                                      (value) =>
                                                          value !==
                                                          booster.value,
                                                  )
                                                : [...selected, booster.value],
                                        )
                                    }
                                >
                                    {booster.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                <div className={styles.filterFooter}>
                    <span className={styles.resultCount} aria-live="polite">
                        {state.status === "ready"
                            ? `Showing ${visible.length} of ${allRows.length} applicants`
                            : "Loading applicants…"}
                    </span>
                    {activeFilters > 0 && (
                        <button
                            type="button"
                            className={styles.clearButton}
                            onClick={clearFilters}
                        >
                            Clear {activeFilters}{" "}
                            {activeFilters === 1 ? "filter" : "filters"}
                        </button>
                    )}
                </div>
            </section>

            <div className={styles.card}>
                <div className={styles.tableScroll}>
                    <div className={styles.table} role="table">
                        <div
                            className={`${styles.gridRow} ${styles.headRow}`}
                            role="row"
                        >
                            <span role="columnheader">Applicant</span>
                            <span role="columnheader">School</span>
                            <span role="columnheader">Reviewers</span>
                            <span role="columnheader">AI score</span>
                            <span role="columnheader">Final score</span>
                            <span role="columnheader">Tag</span>
                            <span role="columnheader">Track</span>
                        </div>
                        {state.status === "loading" && (
                            <div className={styles.skeletons} aria-busy="true">
                                {[0, 1, 2, 3, 4].map((i) => (
                                    <Skeleton
                                        key={i}
                                        variant="rectangular"
                                        height={44}
                                        sx={{ borderRadius: "8px" }}
                                    />
                                ))}
                            </div>
                        )}
                        {state.status === "error" && (
                            <div className={styles.message} role="alert">
                                <p>{state.message}</p>
                                <button
                                    type="button"
                                    className={styles.secondaryButton}
                                    onClick={() => setAttempt((n) => n + 1)}
                                >
                                    Try again
                                </button>
                            </div>
                        )}
                        {state.status === "ready" && visible.length === 0 && (
                            <div className={styles.message}>
                                <p>
                                    {allRows.length === 0
                                        ? "No applications yet."
                                        : "No applicants match these filters."}
                                </p>
                            </div>
                        )}
                        {state.status === "ready" &&
                            visible.map((r) => {
                                const style = tagStyle(r.tag)
                                const content = (
                                    <>
                                        <span
                                            className={styles.applicant}
                                            role="cell"
                                        >
                                            <span className={styles.name}>
                                                <Highlight
                                                    text={r.name}
                                                    query={query}
                                                />
                                            </span>
                                            <span className={styles.email}>
                                                <Highlight
                                                    text={r.email}
                                                    query={query}
                                                />
                                            </span>
                                        </span>
                                        <span
                                            className={styles.school}
                                            role="cell"
                                        >
                                            <Highlight
                                                text={r.school}
                                                query={query}
                                            />
                                        </span>
                                        <span
                                            className={
                                                r.reviewers.length
                                                    ? styles.reviewers
                                                    : styles.unassigned
                                            }
                                            role="cell"
                                        >
                                            {r.reviewers.length
                                                ? reviewerNames(r)
                                                : "Unassigned"}
                                        </span>
                                        <span
                                            className={
                                                r.aiGradeFailed
                                                    ? styles.aiFailed
                                                    : styles.score
                                            }
                                            role="cell"
                                        >
                                            {aiScoreText(r)}
                                        </span>
                                        <span
                                            className={styles.finalCell}
                                            role="cell"
                                        >
                                            <span className={styles.finalScore}>
                                                {scoreText(r.finalScore)}
                                            </span>
                                            {r.edited && (
                                                <span className={styles.edited}>
                                                    edited
                                                </span>
                                            )}
                                        </span>
                                        <span role="cell">
                                            <span
                                                className={styles.tag}
                                                style={{
                                                    background:
                                                        style.background,
                                                    color: style.color,
                                                    borderColor: style.border,
                                                }}
                                            >
                                                <span
                                                    className={styles.tagDot}
                                                />
                                                {tagLabel(r.tag)}
                                            </span>
                                        </span>
                                        <span role="cell">
                                            {r.track ? (
                                                <span
                                                    className={styles.tag}
                                                    style={{
                                                        background: trackStyle(
                                                            r.track,
                                                        ).background,
                                                        color: trackStyle(
                                                            r.track,
                                                        ).color,
                                                        borderColor: trackStyle(
                                                            r.track,
                                                        ).border,
                                                    }}
                                                >
                                                    <span
                                                        className={
                                                            styles.tagDot
                                                        }
                                                    />
                                                    {trackLabel(r.track)}
                                                </span>
                                            ) : (
                                                <span
                                                    className={
                                                        styles.unassigned
                                                    }
                                                >
                                                    —
                                                </span>
                                            )}
                                        </span>
                                    </>
                                )
                                const className = `${styles.gridRow} ${styles.row}`
                                return localPreview ? (
                                    <div
                                        key={r.userId}
                                        className={className}
                                        role="row"
                                    >
                                        {content}
                                    </div>
                                ) : (
                                    <Link
                                        key={r.userId}
                                        href={`/admissions/review?id=${encodeURIComponent(r.userId)}`}
                                        className={className}
                                        role="row"
                                    >
                                        {content}
                                    </Link>
                                )
                            })}
                    </div>
                </div>
            </div>
        </div>
    )
}
