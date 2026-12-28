"use client"

import {
    findFilterOption,
    moveFilterOption,
    searchFilterGroups,
    toggleRange,
    type FilterGroup,
} from "@/util/filter-select"
import {
    KeyboardEvent,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from "react"
import styles from "./FilterSelect.module.scss"

type Props = {
    // Shown before the selected option, for example "Referral"
    label: string
    values: string[]
    groups: FilterGroup[]
    onChange: (values: string[]) => void
    // Choosing this option clears the filter.
    defaultValue: string
    searchLabel: string
    emptyText: string
}

// The width of the menu, as in FilterSelect.module.scss
const POPOVER_WIDTH = 360

// Keep the search open while choosing options from one or more sections.
export function FilterSelect(props: Props) {
    const { groups, values, onChange, defaultValue } = props
    const anchor = useRef<string | null>(null)
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState("")
    // The option that the arrow keys are on
    const [active, setActive] = useState<string | null>(null)
    // The menu opens to the left when it does not fit to the right
    const [alignRight, setAlignRight] = useState(false)
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const searchRef = useRef<HTMLInputElement>(null)
    const id = useId()
    const optionId = (optionValue: string) =>
        `${id}-option-${encodeURIComponent(optionValue)}`

    const shown = useMemo(
        () => searchFilterGroups(groups, query),
        [groups, query],
    )
    const first = values[0] ?? defaultValue
    const summary =
        values.length > 1
            ? `${values.length} selected`
            : (findFilterOption(groups, first)?.label ?? first)

    const close = (focusTrigger: boolean) => {
        anchor.current = null
        setOpen(false)
        setQuery("")
        if (focusTrigger) triggerRef.current?.focus()
    }

    const pick = (value: string, shift: boolean) => {
        if (value === defaultValue) {
            anchor.current = null
            onChange([])
        } else {
            const order = shown
                .flatMap((group) => group.options.map((option) => option.value))
                .filter((option) => option !== defaultValue)
            onChange(
                toggleRange(
                    values,
                    order,
                    value,
                    shift ? anchor.current : null,
                ),
            )
            anchor.current = value
        }
        setActive(value)
        searchRef.current?.focus()
    }

    useEffect(() => {
        if (!open) return
        setActive(first)
        searchRef.current?.focus()
        const onPointerDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target as Node)) close(false)
        }
        document.addEventListener("pointerdown", onPointerDown)
        return () => document.removeEventListener("pointerdown", onPointerDown)
        // Only when the menu opens: `first` and `close` are read at that time
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open])

    // Keep the option that the arrow keys are on in view
    useEffect(() => {
        if (!open || active === null) return
        document
            .getElementById(optionId(active))
            ?.scrollIntoView({ block: "nearest" })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, active])

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === "Escape") {
            event.preventDefault()
            close(true)
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            setActive(
                moveFilterOption(
                    shown,
                    active,
                    event.key === "ArrowDown" ? 1 : -1,
                ),
            )
        } else if (event.key === "Enter") {
            event.preventDefault()
            if (active !== null && findFilterOption(shown, active))
                pick(active, event.shiftKey)
        } else if (event.key === "Tab") {
            close(false)
        }
    }

    return (
        <div
            ref={rootRef}
            className={styles.root}
            data-active={values.length > 0}
        >
            <button
                ref={triggerRef}
                type="button"
                className={styles.trigger}
                aria-haspopup="listbox"
                aria-expanded={open}
                onClick={() => {
                    if (open) {
                        close(false)
                        return
                    }
                    const left =
                        rootRef.current?.getBoundingClientRect().left ?? 0
                    setAlignRight(left + POPOVER_WIDTH > window.innerWidth - 16)
                    setOpen(true)
                }}
            >
                <span className={styles.label}>{props.label}</span>
                <span className={styles.value}>{summary}</span>
                <svg
                    className={styles.chevron}
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    aria-hidden="true"
                >
                    <path d="M6 9l6 6 6-6" />
                </svg>
            </button>
            {values.length > 0 ? (
                <button
                    type="button"
                    className={styles.clear}
                    aria-label={`Clear the ${props.label} filter`}
                    onClick={() => {
                        onChange([])
                        close(true)
                    }}
                >
                    <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        aria-hidden="true"
                    >
                        <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                </button>
            ) : null}

            {open ? (
                <div
                    className={styles.popover}
                    data-align={alignRight ? "right" : "left"}
                    onKeyDown={onKeyDown}
                >
                    <label className={styles.search}>
                        <svg
                            width="15"
                            height="15"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            aria-hidden="true"
                        >
                            <circle cx="11" cy="11" r="7" />
                            <path d="M20 20l-3.5-3.5" />
                        </svg>
                        <input
                            ref={searchRef}
                            type="text"
                            role="combobox"
                            aria-label={props.searchLabel}
                            aria-expanded="true"
                            aria-controls={`${id}-list`}
                            aria-activedescendant={
                                active !== null ? optionId(active) : undefined
                            }
                            placeholder="Search…"
                            value={query}
                            onChange={(event) => {
                                const next = event.target.value
                                setQuery(next)
                                // Go to the first match
                                setActive(
                                    moveFilterOption(
                                        searchFilterGroups(groups, next),
                                        null,
                                        1,
                                    ),
                                )
                            }}
                        />
                    </label>
                    <div
                        id={`${id}-list`}
                        role="listbox"
                        aria-multiselectable="true"
                        aria-label={props.label}
                        className={styles.list}
                    >
                        {shown.length === 0 ? (
                            <p className={styles.empty}>{props.emptyText}</p>
                        ) : null}
                        {shown.map((group, index) => (
                            <div
                                key={group.heading ?? index}
                                role="group"
                                aria-label={group.heading}
                                className={styles.group}
                            >
                                {group.heading ? (
                                    <div className={styles.heading}>
                                        {group.heading}
                                    </div>
                                ) : null}
                                {group.options.map((option) => (
                                    <div
                                        key={option.value}
                                        id={optionId(option.value)}
                                        role="option"
                                        aria-selected={
                                            option.value === defaultValue
                                                ? values.length === 0
                                                : values.includes(option.value)
                                        }
                                        data-current={option.value === active}
                                        className={styles.option}
                                        onMouseDown={(event) =>
                                            event.preventDefault()
                                        }
                                        onClick={(event) =>
                                            pick(option.value, event.shiftKey)
                                        }
                                        onPointerMove={() =>
                                            setActive(option.value)
                                        }
                                    >
                                        <svg
                                            className={styles.check}
                                            width="14"
                                            height="14"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="2.6"
                                            aria-hidden="true"
                                        >
                                            <path d="M5 12.5l4.5 4.5L19 7.5" />
                                        </svg>
                                        <span className={styles.optionText}>
                                            <span>{option.label}</span>
                                            {option.detail ? (
                                                <span className={styles.detail}>
                                                    {option.detail}
                                                </span>
                                            ) : null}
                                            {option.badge ? (
                                                <span className={styles.badge}>
                                                    {option.badge}
                                                </span>
                                            ) : null}
                                        </span>
                                        {option.count !== undefined ? (
                                            <span className={styles.count}>
                                                {option.count}
                                            </span>
                                        ) : null}
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                </div>
            ) : null}
        </div>
    )
}
