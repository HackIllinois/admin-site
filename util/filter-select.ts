// Data for the FilterSelect component: choices grouped into sections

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

// For filters where only one choice makes sense: clicking a choice selects
// just that one, and clicking the selected choice again goes back to All
export function toggleOne<T extends string>(
    selected: readonly T[],
    value: T,
): T[] {
    return selected.length === 1 && selected[0] === value ? [] : [value]
}

// Shift applies the clicked choice's new state to the whole visible range.
// Keep selections outside that range, even when a search hides the anchor.
export function toggleRange<T extends string>(
    selected: readonly T[],
    order: readonly T[],
    value: T,
    anchor: T | null,
): T[] {
    const start = anchor === null ? -1 : order.indexOf(anchor)
    const end = order.indexOf(value)
    const range =
        start < 0 || end < 0
            ? [value]
            : order.slice(Math.min(start, end), Math.max(start, end) + 1)
    const next = new Set(selected)
    const remove = next.has(value)
    for (const item of range) {
        if (remove) next.delete(item)
        else next.add(item)
    }
    return [...next]
}
