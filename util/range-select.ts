// Shift-click selection for a list of rows, like a file manager: the clicked
// row and every row between it and the last clicked row take the clicked
// row's new state (all checked, or all unchecked).
export function selectRange(
    selected: ReadonlySet<string>,
    orderedIds: readonly string[],
    anchorId: string | null,
    clickedId: string,
): Set<string> {
    const next = new Set(selected)
    const check = !selected.has(clickedId)
    const to = orderedIds.indexOf(clickedId)
    const from = anchorId === null ? -1 : orderedIds.indexOf(anchorId)

    // No anchor on screen (first click, or it was filtered out): one row only
    const [start, end] =
        from === -1 || to === -1
            ? [to, to]
            : [Math.min(from, to), Math.max(from, to)]
    const ids = to === -1 ? [clickedId] : orderedIds.slice(start, end + 1)
    for (const id of ids) {
        if (check) next.add(id)
        else next.delete(id)
    }
    return next
}
