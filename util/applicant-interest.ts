import type { RegistrationApplicationDraft } from "@/generated"

// Which event tracks the applicant chose on their registration form
export type ApplicantInterest = { software: boolean; hardware: boolean }

export type InterestFilter = "all" | "software" | "hardware" | "both"

export const INTEREST_FILTERS: { value: InterestFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "software", label: "Software" },
    { value: "hardware", label: "Hardware" },
    { value: "both", label: "Both" },
]

// The form stores each answer as "0", "1" or "2"; anything above 0 counts
function interested(answer: string | undefined): boolean {
    return Number(answer) > 0
}

export function applicantInterest(
    registration:
        | Pick<
              RegistrationApplicationDraft,
              "interestSoftware" | "interestHardware"
          >
        | undefined,
): ApplicantInterest | null {
    if (!registration) return null
    return {
        software: interested(registration.interestSoftware),
        hardware: interested(registration.interestHardware),
    }
}

export function interestLabel(interest: ApplicantInterest | null): string {
    if (!interest) return "—"
    if (interest.software && interest.hardware) return "Software & hardware"
    if (interest.software) return "Software"
    if (interest.hardware) return "Hardware"
    return "Neither"
}

export function matchesInterest(
    interest: ApplicantInterest | null | undefined,
    filter: InterestFilter,
): boolean {
    if (filter === "all") return true
    if (!interest) return false
    if (filter === "both") return interest.software && interest.hardware
    return interest[filter]
}
