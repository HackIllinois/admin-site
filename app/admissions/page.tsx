"use client"

import { Skeleton } from "@mui/material"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import {
    AdmissionService,
    AuthService,
    RegistrationService,
    type ApplicantTag,
    type UserInfo,
} from "@/generated"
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
    matchesReviewer,
    reviewerNames,
    reviewerOptions,
    schoolOptions,
    tagCounts,
    trackCounts,
    withApplicationDetails,
    interestCounts,
    TagFilter,
    TrackFilter,
    BoosterFilter,
    ApplicantListRow,
    BOOSTER_FILTERS,
    aiScoreText,
} from "@/util/admissions-list"
import {
    INTEREST_FILTERS,
    type InterestFilter,
} from "@/util/applicant-interest"
import { formatHumanTotal } from "@/util/review-rubric"
import { hasAdminAccess } from "@/util/staff-access"
import { reviewerChoiceLabel, reviewerChoices } from "@/util/review-reviewers"
import {
    bulkAssign,
    bulkAssignSummary,
    withAssignedReviewer,
} from "@/util/bulk-assign"
import {
    aiGrade,
    bulkAssignReviewer,
    bulkSetTag,
    errorMessage,
    finalizeGrades,
} from "./review/api"
import { selectRange } from "@/util/range-select"
import {
    finalGradeText,
    finalizeSummary,
    isGradedRow,
    rowsNeedingAiGrade,
    runAiGrading,
} from "@/util/finalize-grades"
import {
    bulkTag,
    bulkTagSummary,
    validReimbursement,
    withTag,
} from "@/util/bulk-tag"
import styles from "./style.module.scss"
import { localPreviewEnabled } from "@/util/local-preview"
import {
    referralLines,
    referralSourceGroups,
    type ReferralLinkSummary,
    type ReferralSourceFilter,
} from "@/util/referral"
import { FilterSelect } from "@/components/FilterSelect/FilterSelect"
import { listLinks } from "../referrals/api"
import { admissionsPreviewApplicants } from "@/util/admissions-preview"

type LoadState =
    | { status: "loading" }
    | { status: "error"; message: string }
    | { status: "ready"; rows: ApplicantListRow[] }

const TAG_FILTERS: TagFilter[] = ["all", ...APPLICANT_TAGS]
const TRACK_FILTERS: TrackFilter[] = ["all", ...APPLICANT_TRACKS]

// Track and interest tags are a bonus: if their data can't load, show the
// list without them. Interest needs only registrations; track also needs
// decisions, so a failed decisions request leaves just the track unknown.
async function loadTrackData() {
    try {
        const [registrations, decisions] = await Promise.all([
            RegistrationService.getRegistrationAllByType({
                path: { type: "submitted" },
            }),
            AdmissionService.getAdmissionRsvpStaff(),
        ])
        if (registrations.data) {
            if (!decisions.data)
                console.error(
                    "[admissions-list] decisions failed",
                    decisions.error,
                )
            return {
                registrations: registrations.data,
                decisions: decisions.data ?? null,
            }
        }
        console.error(
            "[admissions-list] registrations failed",
            registrations.error,
        )
    } catch (error) {
        console.error("[admissions-list] track data threw", error)
    }
    return null
}

// Who is signed in and which staff can be assigned. Only admins can assign
// (adonix PR #423); for everyone else, or on failure, it stays hidden.
async function loadAssignContext() {
    try {
        const me = await AuthService.getAuthRoles()
        if (!me.data || !hasAdminAccess(me.data.roles)) return null
        // Reviewers must have the STAFF role, or adonix refuses them
        const staff = await AuthService.getAuthRolesListInfoByRole({
            path: { role: "STAFF" },
        })
        if (!staff.data) {
            console.error("[admissions-list] staff failed", staff.error)
            return null
        }
        return { myId: me.data.id, reviewers: staff.data.userInfo }
    } catch (error) {
        console.error("[admissions-list] assign context threw", error)
        return null
    }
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
    const [interest, setInterest] = useState<InterestFilter>("all")
    const [referralSource, setReferralSource] =
        useState<ReferralSourceFilter>("all")
    // All referral links, so that a link with no applicants yet is a choice.
    // Only admins can list them; for staff, the links in the rows are used.
    const [referralLinks, setReferralLinks] = useState<ReferralLinkSummary[]>(
        [],
    )
    const [assignContext, setAssignContext] = useState<{
        myId: string
        reviewers: UserInfo[]
    } | null>(null)
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
    const [assignee, setAssignee] = useState("")
    const [assigning, setAssigning] = useState(false)
    const [assignMessage, setAssignMessage] = useState<{
        kind: "ok" | "error"
        text: string
    } | null>(null)
    const selectAllRef = useRef<HTMLInputElement>(null)
    // The last row checked or unchecked, where a shift-click range starts
    const lastClicked = useRef<string | null>(null)
    const [bulkTagValue, setBulkTagValue] = useState<ApplicantTag | "">("")
    const [bulkReimbursement, setBulkReimbursement] = useState("")
    const [tagging, setTagging] = useState(false)
    // null when idle; otherwise what finalizing is doing right now
    const [finalizing, setFinalizing] = useState<string | null>(null)
    const [finalizeMessage, setFinalizeMessage] = useState<{
        kind: "ok" | "error"
        text: string
    } | null>(null)

    // The Referrals page links here with a referral source
    useEffect(() => {
        const source = new URLSearchParams(window.location.search).get(
            "referral",
        )
        if (source) setReferralSource(source)
    }, [])

    useEffect(() => {
        if (localPreview) return
        let cancelled = false
        loadAssignContext().then((context) => {
            if (!cancelled) setAssignContext(context)
        })
        return () => {
            cancelled = true
        }
    }, [localPreview])

    const isAdmin = assignContext !== null
    useEffect(() => {
        if (!localPreview && !isAdmin) return
        let cancelled = false
        listLinks()
            .then((links) => {
                if (!cancelled) setReferralLinks(links)
            })
            .catch((error) => {
                console.error("[admissions-list] referral links failed", error)
            })
        return () => {
            cancelled = true
        }
    }, [localPreview, isAdmin])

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
                    ? withApplicationDetails(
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
    // Counts follow the reviewer filter, as the pills below do
    const referralSources = useMemo(
        () =>
            referralSourceGroups(
                allRows.filter((r) => matchesReviewer(r, reviewer)),
                referralSource,
                referralLinks,
            ),
        [allRows, reviewer, referralSource, referralLinks],
    )
    const counts = useMemo(
        () => tagCounts(allRows, reviewer),
        [allRows, reviewer],
    )
    const tracks = useMemo(
        () => trackCounts(allRows, reviewer),
        [allRows, reviewer],
    )
    const interests = useMemo(
        () => interestCounts(allRows, reviewer),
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
                referralSource,
                track,
                interest,
            }),
        [
            allRows,
            query,
            reviewer,
            tag,
            school,
            boosters,
            referralSource,
            track,
            interest,
        ],
    )

    const activeFilters = [
        query.trim() !== "",
        reviewer !== "all",
        school !== "",
        tag !== "all",
        track !== "all",
        interest !== "all",
        boosters.length > 0,
        referralSource !== "all",
    ].filter(Boolean).length

    const canAssign = assignContext !== null
    // You first, then the rest of the staff list
    const assignees = useMemo(
        () =>
            assignContext
                ? reviewerChoices(assignContext.reviewers, assignContext.myId)
                : [],
        [assignContext],
    )
    // Only rows on screen count, so a filter never hides a selected row
    const selectedVisible = useMemo(
        () => visible.filter((r) => selected.has(r.userId)),
        [visible, selected],
    )
    const allVisibleSelected =
        visible.length > 0 && selectedVisible.length === visible.length

    useEffect(() => {
        if (selectAllRef.current)
            selectAllRef.current.indeterminate =
                selectedVisible.length > 0 && !allVisibleSelected
    }, [selectedVisible.length, allVisibleSelected])

    // Shift-click checks (or unchecks) every row on screen between this row
    // and the last one clicked
    const toggleRow = (userId: string, shift: boolean) => {
        setAssignMessage(null)
        const anchor = shift ? lastClicked.current : null
        setSelected((prev) =>
            selectRange(
                prev,
                visible.map((r) => r.userId),
                anchor,
                userId,
            ),
        )
        lastClicked.current = userId
    }

    const toggleAllVisible = () => {
        setAssignMessage(null)
        setSelected(
            allVisibleSelected
                ? new Set()
                : new Set(visible.map((r) => r.userId)),
        )
    }

    const onAssign = async () => {
        const reviewer = assignees.find((a) => a.userId === assignee)
        if (!reviewer || selectedVisible.length === 0) return
        setAssigning(true)
        setAssignMessage(null)
        const result = await bulkAssign(
            selectedVisible.map((r) => r.userId),
            reviewer.userId,
            bulkAssignReviewer,
            errorMessage,
        )
        // Rows the reviewer now has, new or not, show them as a reviewer
        const assignedIds = new Set([
            ...result.assigned,
            ...result.alreadyAssigned,
        ])
        setState((prev) =>
            prev.status === "ready"
                ? {
                      status: "ready",
                      rows: withAssignedReviewer(
                          prev.rows,
                          assignedIds,
                          reviewer,
                      ),
                  }
                : prev,
        )
        // Failures stay selected so they can be retried
        setSelected(new Set(result.failed))
        setAssigning(false)
        setAssignMessage(bulkAssignSummary(result, reviewer.name))
    }

    const bulkAmount =
        bulkReimbursement.trim() === "" ? undefined : Number(bulkReimbursement)
    const canBulkTag =
        bulkTagValue !== "" && validReimbursement(bulkTagValue, bulkAmount)
    const busy = assigning || tagging || finalizing !== null

    const onBulkTag = async () => {
        if (!canBulkTag || selectedVisible.length === 0) return
        const newTag = bulkTagValue
        setTagging(true)
        setAssignMessage(null)
        const result = await bulkTag(
            selectedVisible.map((r) => r.userId),
            newTag,
            bulkAmount,
            bulkSetTag,
            errorMessage,
        )
        const updated = new Set(result.updated)
        setState((prev) =>
            prev.status === "ready"
                ? { status: "ready", rows: withTag(prev.rows, updated, newTag) }
                : prev,
        )
        // Failures stay selected so they can be retried
        setSelected(new Set(result.failed))
        setTagging(false)
        setAssignMessage(bulkTagSummary(result, newTag))
    }

    const onFinalize = async () => {
        const graded = allRows.filter(isGradedRow).length
        if (
            !window.confirm(
                `Finalize grades for ${graded} graded ${graded === 1 ? "application" : "applications"}?\n\n` +
                    "Graded applications without an AI score are graded by AI first. " +
                    "Each gets a final grade of 0.3 × AI score + 0.7 × normalized rubric score, " +
                    "and is then locked: only admins can change its scores or tag.",
            )
        )
            return
        setFinalizeMessage(null)
        try {
            const needAi = rowsNeedingAiGrade(allRows)
            setFinalizing(
                needAi.length
                    ? `AI grading 0 / ${needAi.length}…`
                    : "Finalizing…",
            )
            const ai = await runAiGrading(needAi, aiGrade, (p) =>
                setFinalizing(`AI grading ${p.graded} / ${needAi.length}…`),
            )
            setFinalizing("Finalizing…")
            const result = await finalizeGrades()
            setFinalizeMessage(finalizeSummary(result, ai))
            // Reload so every row shows its grade and lock
            setAttempt((n) => n + 1)
        } catch (error) {
            setFinalizeMessage({
                kind: "error",
                text: `Could not finalize grades: ${errorMessage(error)}`,
            })
        } finally {
            setFinalizing(null)
        }
    }

    const clearFilters = () => {
        setQuery("")
        setReviewer("all")
        setSchool("")
        setTag("all")
        setTrack("all")
        setInterest("all")
        setBoosters([])
        setReferralSource("all")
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
                            {isAdmin && (
                                <button
                                    type="button"
                                    className={styles.secondaryButton}
                                    disabled={busy || state.status !== "ready"}
                                    onClick={onFinalize}
                                    title="Run the AI grader on graded rows, give each a final grade and lock it"
                                >
                                    {finalizing ?? "Finalize grades"}
                                </button>
                            )}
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

            {finalizeMessage && (
                <p
                    className={
                        finalizeMessage.kind === "ok"
                            ? styles.bulkOk
                            : styles.bulkError
                    }
                    role={finalizeMessage.kind === "ok" ? "status" : "alert"}
                >
                    {finalizeMessage.text}
                </p>
            )}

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
                    <FilterSelect
                        label="Referral"
                        value={referralSource}
                        groups={referralSources}
                        onChange={setReferralSource}
                        defaultValue="all"
                        searchLabel="Search links and staff"
                        emptyText="No link or staff member matches."
                    />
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
                        aria-labelledby="filter-interest"
                        className={styles.filterRow}
                    >
                        <span id="filter-interest" className={styles.rowLabel}>
                            Interest
                        </span>
                        <div className={styles.pills}>
                            {INTEREST_FILTERS.map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    aria-pressed={interest === option.value}
                                    className={styles.pill}
                                    onClick={() => setInterest(option.value)}
                                >
                                    {option.label}
                                    <span className={styles.pillCount}>
                                        {interests[option.value]}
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

            {canAssign && (selectedVisible.length > 0 || assignMessage) && (
                <div
                    className={styles.bulkBar}
                    role="region"
                    aria-label="Change selected applications"
                >
                    {selectedVisible.length > 0 && (
                        <>
                            <span className={styles.bulkCount}>
                                {selectedVisible.length} selected
                            </span>
                            <label className={styles.select}>
                                <span className={styles.selectLabel}>
                                    Assign to
                                </span>
                                <select
                                    value={assignee}
                                    disabled={busy}
                                    onChange={(e) =>
                                        setAssignee(e.target.value)
                                    }
                                >
                                    <option value="">Choose a reviewer…</option>
                                    {assignees.map((a) => (
                                        <option key={a.userId} value={a.userId}>
                                            {reviewerChoiceLabel(
                                                a,
                                                assignContext?.myId ?? "",
                                            )}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={busy || assignee === ""}
                                onClick={onAssign}
                            >
                                {assigning
                                    ? "Assigning…"
                                    : `Assign ${selectedVisible.length}`}
                            </button>
                            <label className={styles.select}>
                                <span className={styles.selectLabel}>
                                    Set tag
                                </span>
                                <select
                                    value={bulkTagValue}
                                    disabled={busy}
                                    onChange={(e) =>
                                        setBulkTagValue(
                                            e.target.value as ApplicantTag | "",
                                        )
                                    }
                                >
                                    <option value="">Choose a tag…</option>
                                    {APPLICANT_TAGS.map((t) => (
                                        <option key={t} value={t}>
                                            {tagLabel(t)}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {bulkTagValue === "ADMITTED_REIMBURSED" && (
                                <label className={styles.select}>
                                    <span className={styles.selectLabel}>
                                        $
                                    </span>
                                    <input
                                        type="number"
                                        min={1}
                                        className={styles.amountInput}
                                        aria-label="Travel reimbursement"
                                        placeholder="Amount"
                                        value={bulkReimbursement}
                                        disabled={busy}
                                        onChange={(e) =>
                                            setBulkReimbursement(e.target.value)
                                        }
                                    />
                                </label>
                            )}
                            <button
                                type="button"
                                className={styles.primaryButton}
                                disabled={busy || !canBulkTag}
                                onClick={onBulkTag}
                            >
                                {tagging
                                    ? "Tagging…"
                                    : `Tag ${selectedVisible.length}`}
                            </button>
                            <button
                                type="button"
                                className={styles.clearButton}
                                disabled={busy}
                                onClick={() => {
                                    setSelected(new Set())
                                    setAssignMessage(null)
                                }}
                            >
                                Clear selection
                            </button>
                        </>
                    )}
                    {assignMessage && (
                        <span
                            className={
                                assignMessage.kind === "ok"
                                    ? styles.bulkOk
                                    : styles.bulkError
                            }
                            role={
                                assignMessage.kind === "ok" ? "status" : "alert"
                            }
                        >
                            {assignMessage.text}
                        </span>
                    )}
                </div>
            )}

            <div className={styles.card}>
                <div className={styles.tableScroll}>
                    <div className={styles.table} role="table">
                        <div
                            className={`${styles.gridRow} ${styles.headRow} ${canAssign ? styles.selectable : ""}`}
                            role="row"
                        >
                            {canAssign && (
                                <span
                                    role="columnheader"
                                    className={styles.checkCell}
                                >
                                    <input
                                        ref={selectAllRef}
                                        type="checkbox"
                                        aria-label="Select all shown applications"
                                        checked={allVisibleSelected}
                                        disabled={busy || visible.length === 0}
                                        onChange={toggleAllVisible}
                                    />
                                </span>
                            )}
                            <span role="columnheader">Applicant</span>
                            <span role="columnheader">School</span>
                            <span role="columnheader">Reviewers</span>
                            <span role="columnheader">AI score</span>
                            <span role="columnheader">Final score</span>
                            <span
                                role="columnheader"
                                title="Average rubric total from reviewers"
                            >
                                Rubric avg
                            </span>
                            <span
                                role="columnheader"
                                title="0.3 × AI score + 0.7 × normalized rubric score, set when an admin finalizes grades"
                            >
                                Final grade
                            </span>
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
                                                {referralLines(r.referral)
                                                    .length > 0 && (
                                                    <span
                                                        className={
                                                            styles.referred
                                                        }
                                                        title={referralLines(
                                                            r.referral,
                                                        ).join(". ")}
                                                    >
                                                        referred
                                                    </span>
                                                )}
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
                                        <span
                                            className={styles.score}
                                            role="cell"
                                        >
                                            {formatHumanTotal(r.humanTotal)}
                                        </span>
                                        <span
                                            className={styles.finalCell}
                                            role="cell"
                                        >
                                            <span className={styles.finalScore}>
                                                {finalGradeText(r.finalGrade)}
                                            </span>
                                            {r.locked && (
                                                <span
                                                    className={styles.locked}
                                                    title="Grades are finalized. Only admins can change this applicant"
                                                >
                                                    locked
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
                                const href = `/admissions/review?id=${encodeURIComponent(r.userId)}`
                                if (canAssign) {
                                    const isSelected = selected.has(r.userId)
                                    return (
                                        <div
                                            key={r.userId}
                                            className={`${className} ${styles.selectable} ${isSelected ? styles.selected : ""}`}
                                            role="row"
                                        >
                                            <span
                                                role="cell"
                                                className={styles.checkCell}
                                            >
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Select ${r.name}`}
                                                    checked={isSelected}
                                                    disabled={busy}
                                                    // onClick sees the Shift key; onChange does not
                                                    readOnly
                                                    onClick={(e) =>
                                                        toggleRow(
                                                            r.userId,
                                                            e.shiftKey,
                                                        )
                                                    }
                                                    // Stop Shift-click from selecting text
                                                    onMouseDown={(e) => {
                                                        if (e.shiftKey)
                                                            e.preventDefault()
                                                    }}
                                                />
                                            </span>
                                            <Link
                                                href={href}
                                                className={styles.rowLink}
                                            >
                                                {content}
                                            </Link>
                                        </div>
                                    )
                                }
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
                                        href={href}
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
