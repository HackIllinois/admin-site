import type { ReactNode } from "react"

// Middleware verifies each request using the session cookie.
export const dynamic = "force-dynamic"

export default function AdmissionsLayout({
    children,
}: {
    children: ReactNode
}) {
    return children
}
