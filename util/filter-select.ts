// Data for the FilterSelect component: one choice from options in sections

export type FilterOption = {
    value: string
    label: string
    // Small text after the label, for example a link code. Search matches it.
    detail?: string
    // A short mark after the label, for example "Off"
    badge?: string
    // How many rows the option gives
    count?: number
}

export type FilterGroup = {
    // Shown above the options. The first group usually has none.
    heading?: string
    options: FilterOption[]
}

// The groups with only the options that match the search text. A group with
// no match is left out.
export function searchFilterGroups(
    groups: FilterGroup[],
    query: string,
): FilterGroup[] {
    const q = query.trim().toLowerCase()
    if (!q) return groups.filter((group) => group.options.length > 0)
    return groups
        .map((group) => ({
            ...group,
            options: group.options.filter((option) =>
                `${option.label} ${option.detail ?? ""}`
                    .toLowerCase()
                    .includes(q),
            ),
        }))
        .filter((group) => group.options.length > 0)
}

export function findFilterOption(
    groups: FilterGroup[],
    value: string,
): FilterOption | undefined {
    for (const group of groups) {
        const found = group.options.find((option) => option.value === value)
        if (found) return found
    }
    return undefined
}

// The option that the arrow keys go to from `current`, in the order on screen.
// It stops at the first and the last option.
export function moveFilterOption(
    groups: FilterGroup[],
    current: string | null,
    step: 1 | -1,
): string | null {
    const values = groups.flatMap((group) =>
        group.options.map((option) => option.value),
    )
    if (values.length === 0) return null
    const index = current === null ? -1 : values.indexOf(current)
    if (index === -1) return step === 1 ? values[0] : values[values.length - 1]
    return values[Math.min(values.length - 1, Math.max(0, index + step))]
}
