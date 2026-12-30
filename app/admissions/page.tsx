"use client"

import { Skeleton } from "@mui/material"
import Link from "next/link"
import {
    Fragment,
    type ReactNode,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react"
import {
    AdmissionService,
    AuthService,
    RegistrationService,
    type ApplicantTag,
    type UserInfo,
    type RegistrationApplicationDraft,
} from "@/generated"
import { tagLabel, tagStyle, APPLICANT_TAGS } from "@/util/applicant-tags"
import {
    APPLICANT_TRACKS,
    trackLabel,
    trackStyle,
} from "@/util/applicant-tracks"
import {
    applicantPage,
    canAssignApplicant,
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
    gradedBy,
} from "@/util/admissions-list"
import {
    INTEREST_FILTERS,
    interestLabel,
    interestTagLabel,
    interestTags,
    type InterestFilter,
} from "@/util/applicant-interest"
import { formatHumanTotal } from "@/util/review-rubric"
import {
    MAX_TABLE_COLUMNS,
    availableColumns,
    columnLabel,
    defaultColumns,
    gridTemplate,
    readSavedColumns,
    setColumn,
    shownColumns,
    type ColumnKey,
    type ColumnSlots,
} from "@/util/admissions-columns"
import { hasAdminAccess } from "@/util/staff-access"
import { reviewerChoiceLabel, reviewerChoices } from "@/util/review-reviewers"
import {
    bulkAssign,
    bulkAssignSummary,
    setPageSelection,
    withAssignedReviewer,
} from "@/util/bulk-assign"
import {
    aiGrade,
    bulkAssignReviewer,
    bulkSetTag,
    errorMessage,
    finalizeGrades,
} from "./review/api"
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
import { AnswerComparison } from "./comparison/AnswerComparison"
import styles from "./style.module.scss"
import { localPreviewEnabled } from "@/util/local-preview"
import {
    referralLines,
    referralSourceGroups,
    type ReferralLinkSummary,
    type ReferralSourceFilter,
} from "@/util/referral"
import { toggleOne, toggleRange } from "@/util/filter-select"
import { FilterSelect } from "@/components/FilterSelect/FilterSelect"
import { listLinks } from "../referrals/api"
import {
    admissionsPreviewApplicants,
    PREVIEW_MY_ID,
} from "@/util/admissions-preview"

type LoadState =
    | { status: "loading" }
    | { status: "error"; message: string }
    | {
          status: "ready"
          rows: ApplicantListRow[]
          registrations?: RegistrationApplicationDraft[]
      }

function FilterPills<T extends string>(props: {
    label: string
    values: T[]
    onChange: (values: T[]) => void
    options: { value: T; label: string; dot?: string }[]
    counts?: Record<T | "all", number>
    // Allow only one choice at a time (no Shift-click ranges)
    single?: boolean
}) {
    const { label, values, options, counts, onChange, single } = props
    const anchor = useRef<T | null>(null)
    return (
        <div role="group" aria-label={label} className={styles.filterRow}>
            <span className={styles.rowLabel}>{label}</span>
            <div className={styles.pills}>
                <button
                    type="button"
                    aria-pressed={values.length === 0}
                    className={styles.pill}
                    onClick={() => {
                        anchor.current = null
                        onChange([])
                    }}
                >
                    {counts ? "All" : "Any"}
                    {counts && (
                        <span className={styles.pillCount}>{counts.all}</span>
                    )}
                </button>
                {options.map(({ value, label, dot }) => (
                    <button
                        key={value}
                        type="button"
                        aria-pressed={values.includes(value)}
                        className={styles.pill}
                        onClick={(event) => {
                            if (single) {
                                onChange(toggleOne(values, value))
                                return
                            }
                            const order = options.map((option) => option.value)
                            onChange(
                                toggleRange(
                                    values,
                                    order,
                                    value,
                                    event.shiftKey && values.length
                                        ? anchor.current
                                        : null,
                                ),
                            )
                            anchor.current = value
                        }}
                    >
                        {dot && (
                            <span
                                className={styles.pillDot}
                                style={{ background: dot }}
                            />
                        )}
                        {label}
                        {counts && (
                            <span className={styles.pillCount}>
                                {counts[value]}
                            </span>
                        )}
                    </button>
                ))}
            </div>
        </div>
    )
}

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

// Who is signed in, for the Graded mark, and which staff can be assigned.
// Only admins can assign (adonix PR #423); for everyone else, or on failure,
// assigning stays hidden.
async function loadAssignContext(): Promise<{
    myId: string | null
    assign: { myId: string; reviewers: UserInfo[] } | null
}> {
    let myId: string | null = null
    try {
        const me = await AuthService.getAuthRoles()
        if (!me.data) return { myId: null, assign: null }
        myId = me.data.id
        if (!hasAdminAccess(me.data.roles)) return { myId, assign: null }
        const staff = await AuthService.getAuthRolesListInfoByRole({
            path: { role: "STAFF" },
        })
        if (!staff.data) {
            console.error("[admissions-list] staff failed", staff.error)
            return { myId, assign: null }
        }
        return { myId, assign: { myId, reviewers: staff.data.userInfo } }
    } catch (error) {
        console.error("[admissions-list] assign context threw", error)
        return { myId, assign: null }
    }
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

const emptyFilters = {
    query: "",
    reviewer: [] as string[],
    tag: [] as TagFilter[],
    school: [] as string[],
    boosters: [] as BoosterFilter[],
    track: [] as TrackFilter[],
    interest: [] as InterestFilter[],
    referralSource: [] as ReferralSourceFilter[],
}

export default function Admissions() {
    const localPreview = localPreviewEnabled()
    const [state, setState] = useState<LoadState>({ status: "loading" })
    const [attempt, setAttempt] = useState(0)
    const [filters, setFilters] = useState(emptyFilters)
    const {
        query,
        reviewer,
        tag,
        school,
        boosters,
        track,
        interest,
        referralSource,
    } = filters
    const [requestedPage, setRequestedPage] = useState(1)
    const resultsRef = useRef<HTMLDivElement>(null)
    const selectionAnchor = useRef<string | null>(null)
    // All referral links, so that a link with no applicants yet is a choice.
    // Only admins can list them; for staff, the links in the rows are used.
    const [referralLinks, setReferralLinks] = useState<ReferralLinkSummary[]>(
        [],
    )
    const [assignContext, setAssignContext] = useState<{
        myId: string
        reviewers: UserInfo[]
    } | null>(null)
    const [myId, setMyId] = useState<string | null>(null)
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
    const [assignee, setAssignee] = useState("")
    const [assigning, setAssigning] = useState(false)
    const [assignMessage, setAssignMessage] = useState<{
        kind: "ok" | "error"
        text: string
    } | null>(null)
    const selectAllRef = useRef<HTMLInputElement>(null)
    const [gradeSort, setGradeSort] = useState<
        "ascending" | "descending" | "none"
    >("none")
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
        if (source && source !== "all")
            setFilters((prev) => ({ ...prev, referralSource: [source] }))
    }, [])

    useEffect(() => {
        if (localPreview) {
            setMyId(PREVIEW_MY_ID)
            return
        }
        let cancelled = false
        loadAssignContext().then((context) => {
            if (cancelled) return
            setMyId(context.myId)
            setAssignContext(context.assign)
        })
        return () => {
            cancelled = true
        }
    }, [localPreview])

    const isAdmin = assignContext !== null

    // Each person picks the table's columns; the choice is kept per role in
    // this browser
    const columnsStorageKey = `admissions-columns:${isAdmin ? "admin" : "staff"}`
    const [columnSlots, setColumnSlots] = useState<ColumnSlots>(() =>
        defaultColumns(false),
    )
    useEffect(() => {
        let saved: string | null = null
        try {
            saved = window.localStorage.getItem(columnsStorageKey)
        } catch {
            // Storage can be blocked; the defaults still work
        }
        setColumnSlots(readSavedColumns(saved, isAdmin))
    }, [columnsStorageKey, isAdmin])
    const saveColumns = (next: ColumnSlots) => {
        setColumnSlots(next)
        try {
            window.localStorage.setItem(columnsStorageKey, JSON.stringify(next))
        } catch {
            // Keep the choice for this visit only
        }
    }
    const columns = shownColumns(columnSlots)
    const gridStyle = { gridTemplateColumns: gridTemplate(columns, isAdmin) }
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
                setState({
                    status: "ready",
                    rows,
                    registrations: trackData?.registrations,
                })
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
    const matches = useMemo(
        () => filterApplicants(allRows, filters, gradeSort),
        [allRows, filters, gradeSort],
    )
    const {
        rows: pageRows,
        page,
        totalPages,
        first,
    } = applicantPage(matches, requestedPage)

    const activeFilters = [
        query.trim() !== "",
        reviewer.length > 0,
        school.length > 0,
        tag.length > 0,
        track.length > 0,
        interest.length > 0,
        boosters.length > 0,
        referralSource.length > 0,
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
    const assignable = useMemo(
        () => matches.filter(canAssignApplicant),
        [matches],
    )
    const selectedMatches = useMemo(
        () => assignable.filter((r) => selected.has(r.userId)),
        [assignable, selected],
    )
    const pageIds = pageRows.filter(canAssignApplicant).map((r) => r.userId)
    const pageCount = pageIds.filter((id) => selected.has(id)).length
    const pageSelected = pageIds.length > 0 && pageCount === pageIds.length

    useEffect(() => {
        if (selectAllRef.current)
            selectAllRef.current.indeterminate = pageCount > 0 && !pageSelected
    }, [pageCount, pageSelected])

    const clearSelection = () => {
        selectionAnchor.current = null
        setSelected(new Set())
        setAssignMessage(null)
    }

    const changeFilters = (patch: Partial<typeof emptyFilters>) => {
        setFilters((prev) => ({ ...prev, ...patch }))
        setRequestedPage(1)
        clearSelection()
    }

    const toggleRow = (userId: string, shift: boolean) => {
        setAssignMessage(null)
        const anchor = shift ? selectionAnchor.current : null
        setSelected(
            (prev) => new Set(toggleRange([...prev], pageIds, userId, anchor)),
        )
        selectionAnchor.current = userId
    }

    const togglePage = (checked: boolean) => {
        selectionAnchor.current = null
        setAssignMessage(null)
        setSelected((prev) => setPageSelection(prev, pageIds, checked))
    }

    const onAssign = async () => {
        const reviewer = assignees.find((a) => a.userId === assignee)
        if (!reviewer || selectedMatches.length === 0) return
        selectionAnchor.current = null
        setAssigning(true)
        setAssignMessage(null)
        const result = await bulkAssign(
            selectedMatches.map((r) => r.userId),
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
                      ...prev,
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
        setAssignMessage(
            bulkAssignSummary(
                result,
                reviewer.userId === assignContext?.myId ? "you" : reviewer.name,
            ),
        )
    }

    const bulkAmount =
        bulkReimbursement.trim() === "" ? undefined : Number(bulkReimbursement)
    const canBulkTag =
        bulkTagValue !== "" && validReimbursement(bulkTagValue, bulkAmount)
    const busy = assigning || tagging || finalizing !== null

    const onBulkTag = async () => {
        if (!isAdmin || busy || !canBulkTag || !selectedMatches.length) return
        const newTag = bulkTagValue
        selectionAnchor.current = null
        setTagging(true)
        setAssignMessage(null)
        const result = await bulkTag(
            selectedMatches.map((r) => r.userId),
            newTag,
            bulkAmount,
            bulkSetTag,
            errorMessage,
        )
        const updated = new Set(result.updated)
        setState((prev) =>
            prev.status === "ready"
                ? { ...prev, rows: withTag(prev.rows, updated, newTag) }
                : prev,
        )
        setSelected(new Set([...result.failed, ...result.invalidReimbursement]))
        setTagging(false)
        setAssignMessage(bulkTagSummary(result, newTag))
    }

    const onFinalize = async () => {
        if (!isAdmin || busy || state.status !== "ready") return
        const graded = allRows.filter(isGradedRow).length
        if (
            !window.confirm(
                `Finalize grades for all ${graded} eligible applications, including those outside the current filters?\n\n` +
                    "Applications missing AI scores are graded first. Final grades combine 30% AI and 70% normalized technical and passion scores, excluding boosters. " +
                    "Only admins can change finalized grades or tags. Emailed applications are skipped.",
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
            clearSelection()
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

    const goToPage = (next: number) => {
        selectionAnchor.current = null
        setRequestedPage(next)
        resultsRef.current?.focus({ preventScroll: true })
        resultsRef.current?.scrollIntoView({ block: "start" })
    }

    const pagination = totalPages > 1 && (
        <nav aria-label="Applicant pages" className={styles.pagination}>
            <button
                type="button"
                className={styles.secondaryButton}
                aria-label="Previous page"
                disabled={page === 1 || busy}
                onClick={() => goToPage(page - 1)}
            >
                Previous
            </button>
            <span className={styles.resultCount}>
                Page {page} of {totalPages}
            </span>
            <button
                type="button"
                className={styles.secondaryButton}
                aria-label="Next page"
                disabled={page === totalPages || busy}
                onClick={() => goToPage(page + 1)}
            >
                Next
            </button>
        </nav>
    )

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
                            {isAdmin && (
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
                            )}
                            {isAdmin && (
                                <button
                                    type="button"
                                    className={styles.secondaryButton}
                                    disabled={
                                        busy ||
                                        state.status !== "ready" ||
                                        !allRows.some(isGradedRow)
                                    }
                                    onClick={onFinalize}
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
            {isAdmin && state.status === "ready" && (
                <AnswerComparison registrations={state.registrations} />
            )}

            {localPreview && (
                <p className={styles.previewNotice} role="status">
                    Local preview with sample data. Actions are disabled.
                </p>
            )}

            <div className={styles.stats}>
                <StatCard label="Applications" value={stats.total} />
                {isAdmin && (
                    <StatCard
                        label="AI graded"
                        value={stats.aiGraded}
                        total={stats.total}
                    />
                )}
                <StatCard
                    label="Checked by a person"
                    value={stats.checked}
                    total={stats.total}
                />
            </div>

            <fieldset
                className={styles.filterPanel}
                disabled={busy}
                aria-label="Filters"
            >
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
                            onChange={(e) =>
                                changeFilters({ query: e.target.value })
                            }
                        />
                    </label>
                    <FilterSelect
                        label="Reviewer"
                        values={reviewer}
                        groups={[{ options }]}
                        onChange={(values) =>
                            changeFilters({ reviewer: values })
                        }
                        defaultValue="all"
                        searchLabel="Search reviewers"
                        emptyText="No reviewer matches."
                    />
                    <FilterSelect
                        label="School"
                        values={school}
                        groups={[{ options: schools }]}
                        onChange={(values) => changeFilters({ school: values })}
                        defaultValue=""
                        searchLabel="Search schools"
                        emptyText="No school matches."
                    />
                    <FilterSelect
                        label="Referral"
                        values={referralSource}
                        groups={referralSources}
                        onChange={(values) =>
                            changeFilters({ referralSource: values })
                        }
                        defaultValue="all"
                        searchLabel="Search links and staff"
                        emptyText="No link or staff member matches."
                    />
                </div>

                <div className={styles.filterRows}>
                    <FilterPills
                        label="Tag"
                        values={tag}
                        onChange={(values) => changeFilters({ tag: values })}
                        options={APPLICANT_TAGS.map((value) => ({
                            value,
                            label: tagLabel(value),
                            dot: tagStyle(value).dot,
                        }))}
                        counts={counts}
                    />
                    <FilterPills
                        label="Track"
                        values={track}
                        onChange={(values) => changeFilters({ track: values })}
                        options={APPLICANT_TRACKS.map((value) => ({
                            value,
                            label: trackLabel(value),
                            dot: trackStyle(value).dot,
                        }))}
                        counts={tracks}
                    />
                    <FilterPills
                        label="Interest"
                        values={interest}
                        onChange={(values) =>
                            changeFilters({ interest: values })
                        }
                        single
                        options={INTEREST_FILTERS.filter(
                            (option) => option.value !== "all",
                        )}
                        counts={interests}
                    />
                    <FilterPills
                        label="Boosters"
                        values={boosters}
                        onChange={(values) =>
                            changeFilters({ boosters: values })
                        }
                        options={BOOSTER_FILTERS}
                    />
                </div>

                <div
                    ref={resultsRef}
                    tabIndex={-1}
                    className={styles.filterFooter}
                >
                    <span className={styles.resultCount} aria-live="polite">
                        {state.status === "ready" ? (
                            <>
                                Showing{" "}
                                {first
                                    ? `${first}–${first + pageRows.length - 1}`
                                    : 0}{" "}
                                of {matches.length} applicants
                                {matches.length !== allRows.length &&
                                    ` (${allRows.length} total)`}
                            </>
                        ) : (
                            "Loading applicants…"
                        )}
                    </span>
                    {activeFilters > 0 && (
                        <button
                            type="button"
                            className={styles.clearButton}
                            onClick={() => changeFilters(emptyFilters)}
                        >
                            Clear {activeFilters}{" "}
                            {activeFilters === 1 ? "filter" : "filters"}
                        </button>
                    )}
                    <details className={styles.columnsMenu}>
                        <summary className={styles.clearButton}>
                            Columns
                        </summary>
                        <div
                            className={styles.columnsPanel}
                            role="group"
                            aria-label="Table columns"
                        >
                            <p className={styles.columnsHint}>
                                Choose up to {MAX_TABLE_COLUMNS} columns after
                                Applicant.
                            </p>
                            {columnSlots.map((slot, index) => (
                                <label
                                    key={index}
                                    className={styles.columnSlot}
                                >
                                    <span>Column {index + 1}</span>
                                    <select
                                        value={slot ?? ""}
                                        onChange={(event) =>
                                            saveColumns(
                                                setColumn(
                                                    columnSlots,
                                                    index,
                                                    (event.target.value ||
                                                        null) as ColumnKey | null,
                                                ),
                                            )
                                        }
                                    >
                                        <option value="">None</option>
                                        {availableColumns(isAdmin).map(
                                            (key) => (
                                                <option key={key} value={key}>
                                                    {columnLabel(key, isAdmin)}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                </label>
                            ))}
                            <button
                                type="button"
                                className={styles.clearButton}
                                onClick={() =>
                                    saveColumns(defaultColumns(isAdmin))
                                }
                            >
                                Reset to default
                            </button>
                        </div>
                    </details>
                    {pagination}
                </div>
            </fieldset>

            {canAssign && (selectedMatches.length > 0 || assignMessage) && (
                <div
                    className={styles.bulkBar}
                    role="region"
                    aria-label="Change selected applications"
                >
                    {selectedMatches.length > 0 && (
                        <>
                            <span
                                className={styles.bulkCount}
                                aria-live="polite"
                            >
                                {selectedMatches.length} selected
                            </span>
                            {pageSelected &&
                                selectedMatches.length < assignable.length && (
                                    <button
                                        type="button"
                                        className={styles.clearButton}
                                        disabled={busy}
                                        onClick={() => {
                                            selectionAnchor.current = null
                                            setAssignMessage(null)
                                            setSelected(
                                                new Set(
                                                    assignable.map(
                                                        (r) => r.userId,
                                                    ),
                                                ),
                                            )
                                        }}
                                    >
                                        Select all {assignable.length} matching
                                        applications
                                    </button>
                                )}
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
                                    : `Assign ${selectedMatches.length}`}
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
                                        min={0.01}
                                        step="any"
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
                                    : `Tag ${selectedMatches.length}`}
                            </button>
                            <button
                                type="button"
                                className={styles.clearButton}
                                disabled={busy}
                                onClick={clearSelection}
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
                            style={gridStyle}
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
                                        aria-label="Select all applications on this page"
                                        checked={pageSelected}
                                        disabled={busy || pageIds.length === 0}
                                        onChange={(event) =>
                                            togglePage(event.target.checked)
                                        }
                                    />
                                </span>
                            )}
                            <span role="columnheader">Applicant</span>
                            {columns.map((key) =>
                                key === "finalGrade" ? (
                                    <span
                                        key={key}
                                        role="columnheader"
                                        aria-sort={gradeSort}
                                        title="0.3 × AI score + 0.7 × normalized technical + passion score (no boosters), set when an admin finalizes grades"
                                    >
                                        <button
                                            type="button"
                                            className={styles.gradeSort}
                                            disabled={busy}
                                            onClick={() => {
                                                selectionAnchor.current = null
                                                setRequestedPage(1)
                                                setGradeSort(
                                                    gradeSort === "descending"
                                                        ? "ascending"
                                                        : gradeSort ===
                                                            "ascending"
                                                          ? "none"
                                                          : "descending",
                                                )
                                            }}
                                        >
                                            Final grade{" "}
                                            <span aria-hidden="true">
                                                {gradeSort === "descending"
                                                    ? "↓"
                                                    : gradeSort === "ascending"
                                                      ? "↑"
                                                      : "↕"}
                                            </span>
                                        </button>
                                    </span>
                                ) : (
                                    <span
                                        key={key}
                                        role="columnheader"
                                        title={
                                            key === "human"
                                                ? isAdmin
                                                    ? "Average total including boosters"
                                                    : "Your total including boosters"
                                                : key === "interest"
                                                  ? "Software or Hardware: chose only that area, or both with it first. Both: chose both"
                                                  : undefined
                                        }
                                    >
                                        {columnLabel(key, isAdmin)}
                                    </span>
                                ),
                            )}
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
                        {state.status === "ready" && matches.length === 0 && (
                            <div className={styles.message}>
                                <p>
                                    {allRows.length === 0
                                        ? "No applications yet."
                                        : "No applicants match these filters."}
                                </p>
                            </div>
                        )}
                        {state.status === "ready" &&
                            pageRows.map((r) => {
                                const style = tagStyle(r.tag)
                                const humanScore = isAdmin
                                    ? r.humanTotal
                                    : r.reviewers.find(
                                          (review) =>
                                              review.reviewerId === myId,
                                      )?.total
                                const cells: Record<ColumnKey, ReactNode> = {
                                    school: (
                                        <span
                                            className={styles.school}
                                            role="cell"
                                        >
                                            <Highlight
                                                text={r.school}
                                                query={query}
                                            />
                                        </span>
                                    ),
                                    reviewers: (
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
                                    ),
                                    human: (
                                        <span
                                            className={styles.score}
                                            role="cell"
                                        >
                                            {formatHumanTotal(humanScore)}
                                        </span>
                                    ),
                                    aiScore: (
                                        <span
                                            className={styles.score}
                                            role="cell"
                                        >
                                            {aiScoreText(
                                                r,
                                                assignContext?.myId,
                                            )}
                                        </span>
                                    ),
                                    finalGrade: (
                                        <span
                                            className={styles.score}
                                            role="cell"
                                        >
                                            {finalGradeText(r.finalGrade)}
                                            {r.locked && (
                                                <span
                                                    className={styles.referred}
                                                >
                                                    Locked
                                                </span>
                                            )}
                                        </span>
                                    ),
                                    tag: (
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
                                    ),
                                    track: (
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
                                    ),
                                    interest: (
                                        <span
                                            className={styles.interestCell}
                                            role="cell"
                                            title={interestLabel(
                                                r.interest ?? null,
                                            )}
                                        >
                                            {interestTags(r.interest).length ? (
                                                interestTags(r.interest).map(
                                                    (tag) => (
                                                        <span
                                                            key={tag}
                                                            className={`${styles.interestTag} ${styles[`interest_${tag}`]}`}
                                                        >
                                                            {interestTagLabel(
                                                                tag,
                                                            )}
                                                        </span>
                                                    ),
                                                )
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
                                    ),
                                }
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
                                                {!canAssignApplicant(r) && (
                                                    <span
                                                        className={
                                                            styles.referred
                                                        }
                                                        title="A decision email is in progress or has already been sent"
                                                    >
                                                        Locked
                                                    </span>
                                                )}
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
                                                {gradedBy(
                                                    r.reviewers,
                                                    myId,
                                                ) && (
                                                    <>
                                                        {" "}
                                                        <span
                                                            className={
                                                                styles.graded
                                                            }
                                                            title="You have scored this application"
                                                        >
                                                            Graded by you
                                                        </span>
                                                    </>
                                                )}
                                            </span>
                                            <span className={styles.email}>
                                                <Highlight
                                                    text={r.email}
                                                    query={query}
                                                />
                                            </span>
                                        </span>
                                        {columns.map((key) => (
                                            <Fragment key={key}>
                                                {cells[key]}
                                            </Fragment>
                                        ))}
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
                                            style={gridStyle}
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
                                                    disabled={
                                                        busy ||
                                                        !canAssignApplicant(r)
                                                    }
                                                    onChange={(event) =>
                                                        toggleRow(
                                                            r.userId,
                                                            event.nativeEvent instanceof
                                                                MouseEvent &&
                                                                event
                                                                    .nativeEvent
                                                                    .shiftKey,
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
                                    <Link
                                        key={r.userId}
                                        href={href}
                                        className={className}
                                        style={gridStyle}
                                        role="row"
                                    >
                                        {content}
                                    </Link>
                                ) : (
                                    <Link
                                        key={r.userId}
                                        href={href}
                                        className={className}
                                        style={gridStyle}
                                        role="row"
                                    >
                                        {content}
                                    </Link>
                                )
                            })}
                    </div>
                </div>
                {pagination}
            </div>
        </div>
    )
}
