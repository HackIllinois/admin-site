// Turns an applicant-entered link into a safe http(s) URL, or null.
// Adds https:// when no scheme is given; rejects other schemes such as
// javascript: so a link from an application can't run code when clicked.
export function externalUrl(value: string | null | undefined): string | null {
    const text = (value ?? "").trim()
    if (!text) return null
    const candidate = /^[a-z][a-z\d+.-]*:/i.test(text)
        ? text
        : `https://${text}`
    try {
        const url = new URL(candidate)
        if (url.protocol !== "http:" && url.protocol !== "https:") return null
        if (!url.hostname.includes(".")) return null
        return url.href
    } catch {
        return null
    }
}
