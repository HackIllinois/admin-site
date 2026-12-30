import {
    ResumeService,
    SeasonService,
    StaffService,
    type StaffInfo,
    type StaffUpload,
} from "@/generated"
import {
    compareStaff,
    toAdminRequest,
    toSelfRequest,
    type StaffForm,
    type UploadKind,
} from "@/util/staff-profile"

// Errors are shown on the page, so this throws instead of opening an alert like handleError
function unwrap<T>(result: { data?: T; error?: unknown }): T {
    if (result.error !== undefined || result.data === undefined) {
        const { error } = result
        throw new Error(
            error && typeof error === "object" && "message" in error
                ? String(error.message)
                : "Something went wrong. Please try again.",
        )
    }
    return result.data
}

export async function loadSeasons(): Promise<number[]> {
    return unwrap(await SeasonService.getSeasonAll()).years
}

/** The caller's profile for the current season, or null if they haven't made one. */
export async function loadMyProfile(): Promise<StaffInfo | null> {
    const result = await StaffService.getStaffMe()
    if (result.response.status === 404) return null
    return unwrap(result)
}

export async function loadStaff(year: number): Promise<StaffInfo[]> {
    const staff = unwrap(await StaffService.getStaff({ query: { year } }))
    return staff.slice().sort(compareStaff)
}

export type StaffAccount = { userId: string; name: string; email: string }

export async function loadStaffAccounts(): Promise<StaffAccount[]> {
    return unwrap(await StaffService.getStaffShiftCandidates()).users
}

export async function saveMyProfile(form: StaffForm) {
    unwrap(await StaffService.putStaffMe({ body: toSelfRequest(form) }))
}

export async function saveStaff(userId: string, year: number, form: StaffForm) {
    unwrap(
        await StaffService.putStaffByUserId({
            path: { userId },
            query: { year },
            body: toAdminRequest(form),
        }),
    )
}

export async function deleteStaff(userId: string, year: number) {
    unwrap(
        await StaffService.deleteStaffByUserId({
            path: { userId },
            query: { year },
        }),
    )
}

/** Uploads a file straight to S3 and returns the id to save in the profile. */
export async function uploadStaffFile(
    kind: UploadKind,
    file: File,
): Promise<string> {
    const upload: StaffUpload = unwrap(
        kind === "picture"
            ? await StaffService.postStaffProfilePictureUpload()
            : await StaffService.postStaffResumeUpload(),
    )

    const form = new FormData()
    for (const [name, value] of Object.entries(upload.fields)) {
        form.append(name, value)
    }
    form.append("file", file) // S3 ignores everything after the file

    const response = await fetch(upload.url, {
        method: "POST",
        body: form,
    }).catch(() => null)
    if (!response?.ok) {
        throw new Error(`Could not upload the ${kind}. Please try again.`)
    }
    return upload.id
}

export async function resumeDownloadUrl(resumeId: string): Promise<string> {
    const result = await ResumeService.getResumeDownloadById({
        path: { id: resumeId },
    })
    return unwrap(result).url
}
