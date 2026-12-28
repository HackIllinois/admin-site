import { useMemo, useState } from "react"
import Link from "next/link"
import type { RegistrationApplicationDraft as Registration } from "@/generated"
import { applicationQuestions } from "@/util/admissions/questions"
import {
    minimumWords,
    minimumSimilarity,
    similarAnswers,
    type Question,
} from "@/util/admissions/answer-comparison"
import common from "../style.module.scss"
import styles from "./comparison.module.scss"

export function AnswerComparison({
    registrations,
}: {
    registrations?: Registration[]
}) {
    const [open, setOpen] = useState(false)
    const [question, setQuestion] = useState<Question>("application1")
    const result = useMemo(
        () =>
            open && registrations
                ? similarAnswers(registrations, question)
                : null,
        [open, registrations, question],
    )

    return (
        <div>
            <button
                type="button"
                className={common.secondaryButton}
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                {open ? "Close comparison" : "Compare answers"}
            </button>
            {open && (
                <section
                    className={styles.comparison}
                    aria-label="Answer comparison"
                >
                    <h2>Compare answers</h2>
                    <p>
                        Compare all submitted answers to one question,
                        regardless of table filters. Similar wording alone
                        cannot tell you whether someone used AI. These results
                        do not affect scores or decisions.
                    </p>
                    <label>
                        Question to compare
                        <select
                            value={question}
                            onChange={(e) =>
                                setQuestion(e.target.value as Question)
                            }
                        >
                            {applicationQuestions.map(({ key, title }) => (
                                <option key={key} value={key}>
                                    {title}
                                </option>
                            ))}
                        </select>
                    </label>
                    <p>
                        {
                            applicationQuestions.find((q) => q.key === question)
                                ?.title
                        }
                    </p>
                    <p className={styles.hint}>
                        This browser compares groups of three consecutive words
                        using cosine similarity. It shows pairs with at least{" "}
                        {minimumWords} words in each answer and{" "}
                        {minimumSimilarity * 100}% overlap or more.
                    </p>
                    {!result ? (
                        <p role="alert">
                            Answers could not be loaded. Reload the page to try
                            again.
                        </p>
                    ) : (
                        <>
                            <p role="status">
                                {result.total
                                    ? `Showing ${result.pairs.length} of ${result.total} similar pairs, highest overlap first.`
                                    : "No similar pairs for this question."}
                            </p>
                            {result.pairs.map(({ left, right, similarity }) => (
                                <article
                                    key={JSON.stringify([
                                        left.userId,
                                        right.userId,
                                    ])}
                                >
                                    <h3>
                                        {Math.round(similarity * 100)}% overlap
                                    </h3>
                                    <div className={styles.pair}>
                                        {[left, right].map((reg) => (
                                            <div key={reg.userId}>
                                                <Link
                                                    prefetch={false}
                                                    href={`/admissions/review?id=${encodeURIComponent(reg.userId)}`}
                                                >
                                                    {[
                                                        reg.firstName,
                                                        reg.lastName,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(" ") ||
                                                        reg.userId}
                                                </Link>
                                                <p>{reg[question]}</p>
                                            </div>
                                        ))}
                                    </div>
                                </article>
                            ))}
                        </>
                    )}
                </section>
            )}
        </div>
    )
}
