import { requiresAdmin, signInUrl, staffAccess } from "@/util/staff-access"
import { localPreviewEnabled } from "@/util/local-preview"
import { NextRequest, NextResponse } from "next/server"

export async function middleware(request: NextRequest) {
    if (localPreviewEnabled()) {
        // The local preview uses a staff account and sample data. Email tools use live lists.
        return requiresAdmin(request.nextUrl.pathname)
            ? new NextResponse(
                  "Email tools are unavailable in the staff preview.",
                  { status: 403 },
              )
            : NextResponse.next()
    }

    const access = await staffAccess(
        request.cookies.get("jwt")?.value,
        fetch,
        request.nextUrl.pathname,
    )
    if (access === "staff") return NextResponse.next()

    if (access === "sign-in") {
        const destination = signInUrl(request.nextUrl.toString())
        return NextResponse.redirect(
            new URL(destination, request.nextUrl.origin),
        )
    }

    return new NextResponse(
        access === "forbidden"
            ? requiresAdmin(request.nextUrl.pathname)
                ? "This page is available to HackIllinois admins."
                : "This page is available to HackIllinois staff."
            : "Unable to verify staff access. Please try again.",
        {
            status: access === "forbidden" ? 403 : 503,
            headers: { "Cache-Control": "no-store" },
        },
    )
}

export const config = {
    matcher: [
        "/admissions/:path*",
        "/referrals/:path*",
        "/staff/:path*",
        "/email",
        "/newsletters",
    ],
}
