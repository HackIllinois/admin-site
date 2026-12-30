const API_URL = "https://adonix.hackillinois.org"

export function hasStaffAccess(roles: readonly unknown[]) {
    return roles.includes("STAFF") || roles.includes("ADMIN")
}

export function hasAdminAccess(roles: readonly unknown[]) {
    return roles.includes("ADMIN")
}

export function requiresAdmin(pathname: string) {
    return ["/email", "/newsletters", "/rsvp-deadlines"].includes(
        pathname.replace(/\/$/, ""),
    )
}

export function signInUrl(currentUrl: string, provider = "google") {
    if (process.env.NEXT_PUBLIC_API_URL !== undefined) return "/account"

    const url = new URL(`/auth/login/${encodeURIComponent(provider)}`, API_URL)
    url.searchParams.set("redirect", currentUrl)
    return url.toString()
}

export async function staffAccess(
    session: string | undefined,
    fetchRoles: typeof fetch = fetch,
    pathname = "/admissions",
) {
    if (!session) return "sign-in"

    try {
        const base = process.env.NEXT_PUBLIC_API_URL ?? API_URL
        const response = await fetchRoles(new URL("/auth/roles/", base), {
            headers: { cookie: `jwt=${session}` },
            cache: "no-store",
            // Cloudflare Workers only supports following redirects or handling them manually.
            redirect: "manual",
        })
        if (response.status === 401) return "sign-in"
        if (response.status === 403) {
            const error = (await response.json())?.error
            return error === "TokenExpired" ? "sign-in" : "forbidden"
        }
        if (!response.ok) return "unavailable"

        const data = await response.json()
        if (!Array.isArray(data?.roles)) return "unavailable"
        const allowed = requiresAdmin(pathname)
            ? hasAdminAccess
            : hasStaffAccess
        return allowed(data.roles) ? "staff" : "forbidden"
    } catch {
        return "unavailable"
    }
}
