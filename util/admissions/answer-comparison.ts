import type { RegistrationApplicationDraft as Registration } from "@/generated"
import type { applicationQuestions } from "./questions"

export type Question = (typeof applicationQuestions)[number]["key"]
type Pair = { left: Registration; right: Registration; similarity: number }

export const minimumWords = 20
export const minimumSimilarity = 0.8
const displayLimit = 100

// Each distinct three-word phrase is a yes/no feature. Its cosine similarity
// is the number of shared phrases divided by the two vector lengths.
export function similarAnswers(
    rows: readonly Registration[],
    question: Question,
) {
    const byPhrase = new Map<string, number[]>()
    const lengths: number[] = []
    const pairs: Pair[] = []
    let total = 0
    rows.forEach((right, index) => {
        const words = right[question]
            ?.normalize("NFKC")
            .toLowerCase()
            .match(/[\p{L}\p{M}\p{N}]+/gu)
        if (!words || words.length < minimumWords) return
        const phrases = new Set<string>()
        for (let i = 2; i < words.length; i++) {
            phrases.add(`${words[i - 2]} ${words[i - 1]} ${words[i]}`)
        }
        lengths[index] = phrases.size

        // Only compare with earlier responses sharing at least one phrase.
        const shared = new Map<number, number>()
        for (const phrase of phrases) {
            const earlier = byPhrase.get(phrase) ?? []
            for (const i of earlier) shared.set(i, (shared.get(i) ?? 0) + 1)
            earlier.push(index)
            byPhrase.set(phrase, earlier)
        }
        for (const [i, count] of shared) {
            const left = rows[i]
            if (left.userId === right.userId) continue
            const similarity = count / Math.sqrt(lengths[i] * phrases.size)
            if (similarity < minimumSimilarity) continue
            total++
            if (
                pairs.length === displayLimit &&
                pairs[displayLimit - 1].similarity >= similarity
            )
                continue
            pairs.push({ left, right, similarity })
            pairs.sort((a, b) => b.similarity - a.similarity)
            if (pairs.length > displayLimit) pairs.pop()
        }
    })
    return { pairs, total }
}
