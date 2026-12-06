import { AuthService, Provider, Role } from "@/generated"
import { client } from "@/generated/client.gen"
import { RequestResult } from "@hey-api/client-fetch"
import { useEffect, useState } from "react"
import { signInUrl } from "@/util/staff-access"
import { localPreviewEnabled } from "@/util/local-preview"

// If the error provided is an authentication error, authenticate
function handleAuthErrors(error: unknown): boolean {
    if (
        error &&
        typeof error === "object" &&
        "error" in error &&
        typeof error.error === "string"
    ) {
        if (["TokenInvalid", "TokenExpired", "NoToken"].includes(error.error)) {
            authenticate()
            return true
        }
    }

    return false
}

// Setups up the hey api client by adding interceptors to handle auth & errors
export function setupClient() {
    client.interceptors.request.use((req) => {
        req.headers.set("Content-Type", "application/json")

        return req
    })

    client.interceptors.response.use(async (res) => {
        if (!res.ok) {
            const error = await res.clone().json()

            handleAuthErrors(error)
        }
        return res
    })
}

// Redirects to authentication url
export function authenticate(provider: Provider = "google") {
    const destination = signInUrl(window.location.href, provider)
    if (destination === "/account" && window.location.pathname === "/account") {
        return
    }
    window.location.replace(destination)
}

// Handles errors with alert dialog, returns data if no error
export function handleError<TData, TError>(
    result: Awaited<RequestResult<TData, TError, false>>,
): TData {
    if (result.error) {
        const authError = handleAuthErrors(result.error)

        let message = `${result.error}`
        if (typeof result.error == "object" && "message" in result.error) {
            message = `${result.error.message}`
        }

        // Don't pop up alerts for auth errors
        if (!authError) {
            alert(message)
        }
        throw new Error(message)
    }

    return result.data!
}

// Gets the roles of the currently authenticated user
// Should use useRoles over this - use getRoles only when token has just changed
export function getRoles() {
    return AuthService.getAuthRoles().then((result) => {
        if (result.error) {
            handleAuthErrors(result.error)
            return []
        }
        return result.data?.roles ?? []
    })
}

// Hook to fetch roles
export function useRoles() {
    const preview = localPreviewEnabled()
    const [roles, setRoles] = useState<Role[]>(preview ? ["STAFF"] : [])

    useEffect(() => {
        if (preview) return
        getRoles()
            .then(setRoles)
            .catch(() => setRoles([]))
    }, [preview])

    return roles
}
