import type { RegistrationApplicationDraft } from "@/generated"

type InterestArea = "software" | "hardware"

// Which areas the applicant chose on their registration form, and which one
// they ranked first (null if they chose neither or didn't rank them)
export type ApplicantInterest = {
    software: boolean
    hardware: boolean
    firstChoice: InterestArea | null
}

// An applicant can have more than one interest tag: someone who chose both
// with software first is tagged Software and Both
export type InterestTag = InterestArea | "both"

export type InterestFilter = "all" | InterestTag

export const INTEREST_FILTERS: { value: InterestFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "software", label: "Software" },
    { value: "hardware", label: "Hardware" },
    { value: "both", label: "Both" },
]

export function interestTagLabel(tag: InterestTag): string {
    return INTEREST_FILTERS.find((filter) => filter.value === tag)!.label
}

// The form ranks each chosen area: "1" is the first choice, "2" the second
// and "0" means not chosen
function rank(answer: string | undefined): number {
    const value = Number(answer)
    return Number.isFinite(value) && value > 0 ? value : 0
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
    const software = rank(registration.interestSoftware)
    const hardware = rank(registration.interestHardware)
    let firstChoice: InterestArea | null = null
    if (software && (!hardware || software < hardware)) firstChoice = "software"
    else if (hardware && (!software || hardware < software))
        firstChoice = "hardware"
    return { software: software > 0, hardware: hardware > 0, firstChoice }
}

// Software: chose only software, or both with software first. Hardware: the
// same for hardware. Both: chose both, whichever came first.
export function interestTags(
    interest: ApplicantInterest | null | undefined,
): InterestTag[] {
    if (!interest) return []
    if (interest.software && interest.hardware)
        return interest.firstChoice ? [interest.firstChoice, "both"] : ["both"]
    if (interest.software) return ["software"]
    if (interest.hardware) return ["hardware"]
    return []
}

export function interestLabel(interest: ApplicantInterest | null): string {
    if (!interest) return "—"
    if (interest.software && interest.hardware)
        return interest.firstChoice
            ? `Software & hardware (${interest.firstChoice} first)`
            : "Software & hardware"
    if (interest.software) return "Software"
    if (interest.hardware) return "Hardware"
    return "Neither"
}

export function matchesInterest(
    interest: ApplicantInterest | null | undefined,
    filter: InterestFilter,
): boolean {
    if (filter === "all") return true
    return interestTags(interest).includes(filter)
}
