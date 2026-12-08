import type {
    AdmissionDecision,
    RegistrationApplicationDraft,
} from "@/generated"
import type { TagStyle } from "./applicant-tags"

// Track tags sit beside the admission decision tag. They are worked out from
// the registration and decision data rather than stored on the backend.
export type ApplicantTrack =
    | "BEGINNER"
    | "GENERAL"
    | "PRO_DONE"
    | "PRO_NOT_DONE"

export const APPLICANT_TRACKS: ApplicantTrack[] = [
    "BEGINNER",
    "GENERAL",
    "PRO_DONE",
    "PRO_NOT_DONE",
]

const LABELS: Record<ApplicantTrack, string> = {
    BEGINNER: "Beginner",
    GENERAL: "General",
    PRO_DONE: "Pro Challenge — challenge done",
    PRO_NOT_DONE: "Pro Challenge — test not done",
}

const STYLES: Record<ApplicantTrack, TagStyle> = {
    BEGINNER: {
        background: "#E7F7F6",
        color: "#0F6B66",
        border: "#B5E3DF",
        dot: "#1A9A92",
    },
    GENERAL: {
        background: "#EEF0F4",
        color: "#3F4A5A",
        border: "#D3D8E0",
        dot: "#6B7686",
    },
    PRO_DONE: {
        background: "#F1EAFD",
        color: "#5B2DB0",
        border: "#D6C5F5",
        dot: "#7A45E0",
    },
    PRO_NOT_DONE: {
        background: "#FDEDF5",
        color: "#A12667",
        border: "#F4C4DC",
        dot: "#D23F8A",
    },
}

export function trackLabel(track: ApplicantTrack): string {
    return LABELS[track]
}

export function trackStyle(track: ApplicantTrack): TagStyle {
    return STYLES[track]
}

// True when the applicant reported no previous hackathons
export function isBeginner(hackathonsParticipated: string | undefined) {
    const answer = (hackathonsParticipated ?? "").trim().toLowerCase()
    if (!answer) return false
    if (/^(none|never|no|zero)\b/.test(answer)) return true
    const count = Number.parseInt(answer, 10)
    return count === 0
}

export function applicantTrack(
    registration:
        | Pick<RegistrationApplicationDraft, "pro" | "hackathonsParticipated">
        | undefined,
    decision: Pick<AdmissionDecision, "correctProChallenge"> | null | undefined,
): ApplicantTrack | null {
    if (!registration || (registration.pro && decision === null)) return null
    if (registration.pro)
        return decision?.correctProChallenge ? "PRO_DONE" : "PRO_NOT_DONE"
    return isBeginner(registration.hackathonsParticipated)
        ? "BEGINNER"
        : "GENERAL"
}
