import {
    BOOSTER_OPTIONS,
    BOOSTER_POINTS,
    RUBRIC_MAX_TOTAL,
    boosterCheckState,
    boosterPointsLabel,
    rubricTotal,
    type BoosterChecks,
} from "@/util/review-rubric"
import styles from "./style.module.scss"

type Props = {
    aiScore: number | null
    aiReasons: string[]
    aiGradedAt: number | null
    technical: number | null
    passion: number | null
    boosters: BoosterChecks
    // The applicant reported 4+ hackathons, so the hackathon booster is on
    fourPlusHackathons: boolean
    // Why the referral booster is on automatically, or null if it is not
    autoReferralReason: string | null
    // This reviewer's score from before the rubric, if any
    legacyScore: number | null
    disabled: boolean
    onTechnical: (score: number) => void
    onPassion: (score: number) => void
    onBooster: (key: keyof BoosterChecks, on: boolean) => void
}

const SCORES = [1, 2, 3, 4, 5]

function ScorePicker(props: {
    label: string
    hint: string
    value: number | null
    disabled: boolean
    onPick: (score: number) => void
}) {
    return (
        <div className={styles.stack}>
            <div className={styles.rubricLabel}>
                <span>{props.label}</span>
                <span className={styles.small}>{props.hint}</span>
            </div>
            <div
                role="radiogroup"
                aria-label={`${props.label} from 1 to 5`}
                className={`${styles.choiceGrid} ${styles.five}`}
            >
                {SCORES.map((n) => (
                    <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={props.value === n}
                        disabled={props.disabled}
                        className={`${styles.choice} ${styles.number}`}
                        onClick={() => props.onPick(n)}
                    >
                        {n}
                    </button>
                ))}
            </div>
        </div>
    )
}

export function ScoreCard(props: Props) {
    const { aiScore, technical, passion, disabled } = props
    const autoReferral = props.autoReferralReason !== null
    const total =
        technical !== null && passion !== null
            ? rubricTotal(
                  technical,
                  passion,
                  props.boosters,
                  props.fourPlusHackathons,
                  autoReferral,
              )
            : null

    return (
        <div className={styles.card}>
            <div className={styles.row}>
                <h2 className={styles.cardTitle}>AI SCORE</h2>
                {aiScore !== null && props.aiGradedAt !== null ? (
                    <span className={styles.small}>
                        graded{" "}
                        {new Date(props.aiGradedAt).toLocaleDateString(
                            undefined,
                            { month: "short", day: "numeric" },
                        )}
                    </span>
                ) : null}
            </div>
            {aiScore !== null ? (
                <>
                    <div className={styles.bigScore}>
                        <span>{aiScore}</span>
                        <span>/ 5</span>
                    </div>
                    {props.aiReasons.length > 0 ? (
                        <ul className={styles.reasons}>
                            {props.aiReasons.map((r, i) => (
                                <li key={i}>{r}</li>
                            ))}
                        </ul>
                    ) : null}
                </>
            ) : (
                <p className={styles.muted} style={{ margin: 0, fontSize: 14 }}>
                    No AI score yet.
                </p>
            )}

            <div className={styles.rubricDivider} />

            <h2 className={styles.cardTitle}>YOUR RUBRIC</h2>
            {props.legacyScore !== null && technical === null ? (
                <p className={styles.small} style={{ margin: 0 }}>
                    You scored this applicant {props.legacyScore}/5 on the old
                    scale. Saving a rubric replaces that score.
                </p>
            ) : null}

            <ScorePicker
                label="Technical"
                hint="1 · weak — 5 · strong"
                value={technical}
                disabled={disabled}
                onPick={props.onTechnical}
            />
            <ScorePicker
                label="Passion"
                hint="genuine interest"
                value={passion}
                disabled={disabled}
                onPick={props.onPassion}
            />

            <fieldset className={styles.boosters} disabled={disabled}>
                <legend className={styles.rubricLabel}>Boosters</legend>
                {BOOSTER_OPTIONS.map((option) => {
                    const { checked, locked } = boosterCheckState(
                        option.key,
                        props.boosters,
                        autoReferral,
                    )
                    return (
                        <label key={option.key} className={styles.booster}>
                            <input
                                type="checkbox"
                                checked={checked}
                                disabled={locked}
                                onChange={(e) =>
                                    props.onBooster(
                                        option.key,
                                        e.target.checked,
                                    )
                                }
                            />
                            <span>{option.label}</span>
                            <span className={styles.boosterPoints}>
                                {boosterPointsLabel(
                                    option.key,
                                    option.points,
                                    props.fourPlusHackathons,
                                )}
                            </span>
                        </label>
                    )
                })}
                {props.fourPlusHackathons ? (
                    <label className={styles.booster}>
                        <input type="checkbox" checked disabled readOnly />
                        <span>Been to 4 or more hackathons</span>
                        <span className={styles.boosterPoints}>
                            +{BOOSTER_POINTS.hackathons}
                        </span>
                    </label>
                ) : null}
                {props.fourPlusHackathons ? (
                    <p className={styles.small} style={{ margin: 0 }}>
                        Hackathon booster (+{BOOSTER_POINTS.hackathons}) is on
                        automatically: they&apos;ve been to 4 or more
                        hackathons. A hackathon win doesn&apos;t add more.
                    </p>
                ) : null}
                {props.autoReferralReason !== null ? (
                    <p className={styles.small} style={{ margin: 0 }}>
                        Referral booster (+{BOOSTER_POINTS.referral}) is on
                        automatically: {props.autoReferralReason}.
                    </p>
                ) : null}
            </fieldset>

            <div className={styles.scoreSummary}>
                <span>
                    Total <strong>{total === null ? "—" : total}</strong>{" "}
                    <span className={styles.muted}>/ {RUBRIC_MAX_TOTAL}</span>
                </span>
                {total === null ? (
                    <span className={styles.small}>
                        Pick technical and passion
                    </span>
                ) : null}
            </div>
        </div>
    )
}
