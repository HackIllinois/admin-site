import styles from "./style.module.scss"

export default function Chip({
    on,
    disabled = false,
    onClick,
    children,
}: {
    on: boolean
    disabled?: boolean
    onClick: () => void
    children: React.ReactNode
}) {
    return (
        <button
            type="button"
            aria-pressed={on}
            disabled={disabled}
            className={`${styles.tagChip} ${on ? styles.tagChipOn : ""}`}
            onClick={onClick}
        >
            {children}
        </button>
    )
}
