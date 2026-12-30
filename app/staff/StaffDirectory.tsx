"use client"

import ChevronLeftIcon from "@mui/icons-material/ChevronLeft"
import ChevronRightIcon from "@mui/icons-material/ChevronRight"
import DeleteIcon from "@mui/icons-material/Delete"
import DescriptionIcon from "@mui/icons-material/Description"
import EditIcon from "@mui/icons-material/Edit"
import {
    Alert,
    Button,
    IconButton,
    MenuItem,
    TextField,
    Tooltip,
} from "@mui/material"
import {
    DataGrid,
    GridActionsCellItem,
    type GridColDef,
} from "@mui/x-data-grid"
import dynamic from "next/dynamic"
import { useCallback, useEffect, useMemo, useState } from "react"
import type { StaffInfo } from "@/generated"
import { staffName, staffTitle, toStaffForm } from "@/util/staff-profile"
import {
    deleteStaff,
    loadStaff,
    loadStaffAccounts,
    resumeDownloadUrl,
    type StaffAccount,
} from "./api"
import StaffAvatar from "./StaffAvatar"
import styles from "./style.module.scss"

// Loaded when first opened, since it includes every school
const StaffProfileDialog = dynamic(() => import("./StaffProfileDialog"))

export default function StaffDirectory({
    years,
    version,
    onChanged,
}: {
    /** Newest first, starting with the current season */
    years: number[]
    /** Changes when profiles were edited elsewhere on the page */
    version: number
    onChanged: () => void
}) {
    const [year, setYear] = useState(years[0])
    const [staff, setStaff] = useState<StaffInfo[]>([])
    const [accounts, setAccounts] = useState<StaffAccount[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    // The profile being edited, or "new" to add one
    const [editing, setEditing] = useState<StaffInfo | "new" | null>(null)

    useEffect(() => {
        // Flipping quickly can answer out of order, so only the latest year counts
        let latest = true
        setLoading(true)
        setError(null)
        loadStaff(year)
            .then((loaded) => latest && setStaff(loaded))
            .catch((caught: Error) => {
                if (!latest) return
                setStaff([])
                setError(`Could not load ${year} staff. ${caught.message}`)
            })
            .finally(() => latest && setLoading(false))
        return () => {
            latest = false
        }
    }, [year, version])

    useEffect(() => {
        loadStaffAccounts()
            .then(setAccounts)
            .catch((caught: Error) =>
                setError(`Could not load staff accounts. ${caught.message}`),
            )
    }, [])

    // Clears the list first, so that nobody edits the old year's rows while the new ones load
    const showYear = (target: number) => {
        setStaff([])
        setYear(target)
    }

    const remove = useCallback(
        async (person: StaffInfo) => {
            const name = `${person.firstName} ${person.lastName}`
            if (
                !confirm(
                    `Delete the ${person.year} profile of ${name}? This can't be undone. Their other years and their account access stay the same.`,
                )
            )
                return
            try {
                await deleteStaff(person.userId, person.year)
                onChanged()
            } catch (caught) {
                setError(
                    `Could not delete ${name}. ${(caught as Error).message}`,
                )
            }
        },
        [onChanged],
    )

    const openResume = useCallback(async (person: StaffInfo) => {
        // Opened before waiting for the link, or the browser would block it
        const tab = window.open("", "_blank")
        try {
            const url = await resumeDownloadUrl(person.resumeId)
            if (tab) tab.location.href = url
        } catch (caught) {
            tab?.close()
            setError(`Could not open the resume. ${(caught as Error).message}`)
        }
    }, [])

    const columns = useMemo<GridColDef<StaffInfo>[]>(
        () => [
            {
                field: "picture",
                headerName: "",
                width: 60,
                sortable: false,
                filterable: false,
                disableColumnMenu: true,
                renderCell: ({ row }) => <StaffAvatar staff={row} size={36} />,
            },
            {
                field: "name",
                headerName: "Name",
                minWidth: 180,
                flex: 1,
                valueGetter: (_value, row) => staffName(row),
            },
            {
                field: "team",
                headerName: "Team",
                minWidth: 120,
                valueGetter: (_value, row) => row.team ?? "Not assigned",
            },
            {
                field: "title",
                headerName: "Title",
                minWidth: 150,
                valueGetter: (_value, row) => staffTitle(row),
            },
            { field: "email", headerName: "Email", minWidth: 200, flex: 1 },
            { field: "graduate", headerName: "Graduation", minWidth: 110 },
            {
                field: "actions",
                type: "actions",
                headerName: "Actions",
                width: 130,
                getActions: ({ row }) => [
                    <GridActionsCellItem
                        key="resume"
                        icon={<DescriptionIcon />}
                        label={`Open the resume of ${staffName(row)}`}
                        disabled={!toStaffForm(row).resumeId}
                        onClick={() => openResume(row)}
                    />,
                    <GridActionsCellItem
                        key="edit"
                        icon={<EditIcon />}
                        label={`Edit ${staffName(row)}`}
                        onClick={() => setEditing(row)}
                    />,
                    <GridActionsCellItem
                        key="delete"
                        icon={<DeleteIcon />}
                        label={`Delete ${staffName(row)}`}
                        onClick={() => remove(row)}
                    />,
                ],
            },
        ],
        [openResume, remove],
    )

    const position = years.indexOf(year)
    const listed = new Set(staff.map(({ userId }) => userId))
    const step = (
        label: string,
        target: number | undefined,
        icon: React.ReactNode,
    ) => (
        <Tooltip title={label}>
            <span>
                <IconButton
                    aria-label={label}
                    disabled={target === undefined}
                    onClick={() => target !== undefined && showYear(target)}
                >
                    {icon}
                </IconButton>
            </span>
        </Tooltip>
    )

    return (
        <section aria-label="All staff">
            <div className={styles.toolbar}>
                <h2>All staff</h2>
                <div className={styles.years}>
                    {step(
                        "Previous year",
                        years[position + 1],
                        <ChevronLeftIcon />,
                    )}
                    <TextField
                        select
                        size="small"
                        value={year}
                        onChange={(event) =>
                            showYear(Number(event.target.value))
                        }
                        slotProps={{
                            select: {
                                SelectDisplayProps: { "aria-label": "Year" },
                            },
                        }}
                    >
                        {years.map((option) => (
                            <MenuItem key={option} value={option}>
                                {option}
                            </MenuItem>
                        ))}
                    </TextField>
                    {step(
                        "Next year",
                        years[position - 1],
                        <ChevronRightIcon />,
                    )}
                </div>
                <span className={styles.count} role="status">
                    {loading
                        ? "Loading…"
                        : `${staff.length} ${staff.length === 1 ? "person" : "people"}`}
                </span>
                <Button
                    variant="contained"
                    disabled={loading}
                    onClick={() => setEditing("new")}
                >
                    Add staff
                </Button>
            </div>

            {error && (
                <Alert
                    severity="error"
                    onClose={() => setError(null)}
                    className={styles.pageError}
                >
                    {error}
                </Alert>
            )}

            <div className={styles.table}>
                <DataGrid
                    rows={staff}
                    columns={columns}
                    getRowId={({ userId }) => userId}
                    loading={loading}
                    disableRowSelectionOnClick
                    localeText={{ noRowsLabel: `No ${year} staff yet` }}
                    initialState={{
                        pagination: { paginationModel: { pageSize: 100 } },
                    }}
                />
            </div>

            {editing && (
                <StaffProfileDialog
                    self={false}
                    year={editing === "new" ? year : editing.year}
                    currentYear={years[0]}
                    profile={editing === "new" ? null : editing}
                    accounts={accounts.filter(
                        ({ userId }) => !listed.has(userId),
                    )}
                    onClose={() => setEditing(null)}
                    onSaved={() => {
                        setEditing(null)
                        onChanged()
                    }}
                />
            )}
        </section>
    )
}
