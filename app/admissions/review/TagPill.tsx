import type { ApplicantTag } from "@/generated"
import { tagLabel, tagStyle, type TagStyle } from "@/util/applicant-tags"
import {
    trackLabel,
    trackStyle,
    type ApplicantTrack,
} from "@/util/applicant-tracks"
import styles from "./style.module.scss"

export function TagPill({
    tag,
    dot = false,
}: {
    tag: ApplicantTag
    dot?: boolean
}) {
    return <StyledPill label={tagLabel(tag)} style={tagStyle(tag)} dot={dot} />
}

export function TrackPill({
    track,
    dot = false,
}: {
    track: ApplicantTrack
    dot?: boolean
}) {
    return (
        <StyledPill
            label={trackLabel(track)}
            style={trackStyle(track)}
            dot={dot}
        />
    )
}

function StyledPill(props: { label: string; style: TagStyle; dot: boolean }) {
    const s = props.style
    return (
        <span
            className={styles.pill}
            style={{
                background: s.background,
                color: s.color,
                borderColor: s.border,
            }}
        >
            {props.dot ? <span className={styles.pillDot} /> : null}
            {props.label}
        </span>
    )
}
