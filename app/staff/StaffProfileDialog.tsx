"use client"

import {
    Alert,
    Autocomplete,
    createFilterOptions,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    MenuItem,
    Switch,
    TextField,
    type TextFieldProps,
} from "@mui/material"
import { FormEvent, useEffect, useRef, useState } from "react"
import type { StaffInfo } from "@/generated"
import {
    STAFF_TEAMS,
    educationOptions,
    graduationOptions,
    missingFields,
    staffPictureUrl,
    staffTitle,
    toStaffForm,
    withSaved,
    type StaffForm,
    type StaffTeam,
    type UploadKind,
} from "@/util/staff-profile"
import schools from "@/util/schools.json"
import {
    saveMyProfile,
    saveStaff,
    uploadStaffFile,
    type StaffAccount,
} from "./api"
import EmojiField from "./EmojiField"
import FileField from "./FileField"
import PictureCropper from "./PictureCropper"
import styles from "./style.module.scss"

// Showing thousands of schools at once would make the list slow
const filterSchools = createFilterOptions<string>({ limit: 50 })

type TextFieldName = Exclude<
    keyof StaffForm,
    "isLead" | "emoji" | "school" | "profilePictureId" | "resumeId"
>

export default function StaffProfileDialog({
    self,
    year,
    currentYear,
    profile,
    accounts = [],
    onClose,
    onSaved,
}: {
    /** Whether staff are editing their own profile, instead of an admin editing anyone's */
    self: boolean
    year: number
    currentYear: number
    /** The profile to edit, or null to create one */
    profile: StaffInfo | null
    /** Accounts an admin can create a profile for */
    accounts?: StaffAccount[]
    onClose: () => void
    onSaved: () => void
}) {
    const [form, setForm] = useState(() =>
        toStaffForm(profile ?? undefined, { clearPlaceholders: self }),
    )
    const [account, setAccount] = useState<StaffAccount | null>(null)
    const [files, setFiles] = useState<Record<UploadKind, File | null>>({
        picture: null,
        resume: null,
    })
    // The photo being cropped, before it becomes files.picture
    const [photo, setPhoto] = useState<File | null>(null)
    const [preview, setPreview] = useState<string>()
    useEffect(() => {
        if (!files.picture) return
        const url = URL.createObjectURL(files.picture)
        setPreview(url)
        return () => URL.revokeObjectURL(url)
    }, [files.picture])
    // Remembers finished uploads, so retrying a failed save doesn't upload the file again
    const uploadedIds = useRef(new Map<File, string>())
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)

    // Past staff may never have given us a resume
    const resumeOptional = !self && year !== currentYear

    const upload = async (kind: UploadKind, savedId: string) => {
        const file = files[kind]
        if (!file) return savedId
        const id =
            uploadedIds.current.get(file) ?? (await uploadStaffFile(kind, file))
        uploadedIds.current.set(file, id)
        return id
    }

    const save = async (event: FormEvent) => {
        event.preventDefault()
        const userId = profile?.userId ?? account?.userId
        const missing = missingFields(form, {
            self,
            picture: files.picture !== null,
            resume: files.resume !== null || resumeOptional,
        })
        if (!self && !userId) missing.unshift("account")
        if (missing.length > 0) {
            setError(`Still needed: ${missing.join(", ")}.`)
            return
        }

        setError(null)
        setSaving(true)
        try {
            const complete = {
                ...form,
                profilePictureId: await upload(
                    "picture",
                    form.profilePictureId,
                ),
                resumeId: await upload("resume", form.resumeId),
            }
            if (self) await saveMyProfile(complete)
            else await saveStaff(userId!, year, complete)
            onSaved()
        } catch (caught) {
            setError(
                caught instanceof Error ? caught.message : "Could not save.",
            )
            setSaving(false)
        }
    }

    const field = (
        name: TextFieldName,
        label: string,
        props: TextFieldProps = {},
    ) => (
        <TextField
            name={name}
            label={label}
            value={form[name]}
            onChange={(event) =>
                setForm((current) => ({
                    ...current,
                    [name]: event.target.value,
                }))
            }
            disabled={saving}
            size="small"
            fullWidth
            {...props}
        />
    )
    const choices = (options: string[]) =>
        options.map((option) => (
            <MenuItem key={option} value={option}>
                {option}
            </MenuItem>
        ))
    const chooseFile = (kind: UploadKind) => (file: File) =>
        setFiles((current) => ({ ...current, [kind]: file }))

    let heading = self ? `Your ${year} profile` : `Add ${year} staff`
    if (!self && profile) {
        heading = `${profile.firstName} ${profile.lastName}, ${year}`
    }

    return (
        <Dialog
            open
            // Clicking outside is ignored, since it would lose what was typed
            onClose={(_event, reason) => {
                if (reason === "escapeKeyDown" && !saving) onClose()
            }}
            maxWidth="md"
            fullWidth
            aria-labelledby="staff-profile-heading"
        >
            <form onSubmit={save} noValidate className={styles.form}>
                <DialogTitle id="staff-profile-heading">{heading}</DialogTitle>
                <DialogContent dividers>
                    {!self && !profile && (
                        <Autocomplete
                            className={styles.accountPicker}
                            options={accounts}
                            value={account}
                            onChange={(_event, chosen) => setAccount(chosen)}
                            getOptionLabel={({ name, email }) =>
                                `${name} (${email})`
                            }
                            getOptionKey={({ userId }) => userId}
                            isOptionEqualToValue={(a, b) =>
                                a.userId === b.userId
                            }
                            noOptionsText="No accounts left. They need to sign in with their @hackillinois.org email first."
                            disabled={saving}
                            size="small"
                            renderInput={(params) => (
                                <TextField
                                    {...params}
                                    label="Account"
                                    helperText="Everyone who has signed in with a @hackillinois.org email and has no profile this year"
                                />
                            )}
                        />
                    )}

                    <h3>On the public team page</h3>
                    <div className={styles.fields}>
                        {field("displayName", "Display name (optional)", {
                            helperText:
                                "Your full name as you want it shown. Defaults to first and last name.",
                        })}
                        {!self &&
                            field("team", "Team", {
                                select: true,
                                children: choices(STAFF_TEAMS),
                            })}
                        {!self &&
                            field("title", "Custom title (optional)", {
                                placeholder: form.team
                                    ? staffTitle({
                                          team: form.team as StaffTeam,
                                          isLead: form.isLead,
                                      })
                                    : "",
                                helperText:
                                    "Only needed to replace the title based on the team",
                                slotProps: { inputLabel: { shrink: true } },
                            })}
                        {!self && (
                            <FormControlLabel
                                control={
                                    <Switch
                                        checked={form.isLead}
                                        onChange={(_event, isLead) =>
                                            setForm((current) => ({
                                                ...current,
                                                isLead,
                                            }))
                                        }
                                        disabled={saving}
                                    />
                                }
                                label="Team lead"
                            />
                        )}
                        <EmojiField
                            value={form.emoji}
                            disabled={saving}
                            onChange={(emoji) =>
                                setForm((current) => ({ ...current, emoji }))
                            }
                        />
                        {field("funFact", "Fun fact", {
                            multiline: true,
                            className: styles.wide,
                        })}
                    </div>
                    <FileField
                        kind="picture"
                        label="Profile picture"
                        hint="Anyone can see this. You can crop it after choosing a photo."
                        file={files.picture}
                        preview={
                            preview ?? staffPictureUrl(form.profilePictureId)
                        }
                        saved={form.profilePictureId !== ""}
                        disabled={saving}
                        onChoose={setPhoto}
                    />

                    <h3>For sponsors</h3>
                    <div className={styles.fields}>
                        {field("firstName", "First name")}
                        {field("lastName", "Last name")}
                        {field("email", "Contact email", { type: "email" })}
                        <Autocomplete
                            options={withSaved(schools, form.school)}
                            value={form.school}
                            onChange={(_event, school) =>
                                setForm((current) => ({ ...current, school }))
                            }
                            filterOptions={filterSchools}
                            disableClearable
                            disabled={saving}
                            size="small"
                            renderInput={(params) => (
                                <TextField {...params} label="School" />
                            )}
                        />
                        {field("major", "Major")}
                        {field("education", "Level of study", {
                            select: true,
                            children: choices(
                                withSaved(educationOptions, form.education),
                            ),
                        })}
                        {field("graduate", "Graduation", {
                            select: true,
                            children: choices(
                                graduationOptions(year, form.graduate),
                            ),
                        })}
                    </div>
                    <FileField
                        kind="resume"
                        label={resumeOptional ? "Resume (optional)" : "Resume"}
                        hint="Only sponsors and admins can see this. PDF, up to 2 MB."
                        file={files.resume}
                        saved={form.resumeId !== ""}
                        disabled={saving}
                        onChoose={chooseFile("resume")}
                    />
                </DialogContent>
                {error && (
                    <Alert severity="error" className={styles.formError}>
                        {error}
                    </Alert>
                )}
                <DialogActions>
                    <Button onClick={onClose} disabled={saving} color="inherit">
                        Cancel
                    </Button>
                    <Button type="submit" variant="contained" disabled={saving}>
                        {saving ? "Saving…" : "Save"}
                    </Button>
                </DialogActions>
            </form>
            {photo && (
                <PictureCropper
                    photo={photo}
                    onClose={() => setPhoto(null)}
                    onCropped={(picture) => {
                        chooseFile("picture")(picture)
                        setPhoto(null)
                    }}
                />
            )}
        </Dialog>
    )
}
