import assert from "node:assert/strict"
import { test } from "node:test"
import { accessibleRoutes } from "../util/routes"
import { hasAdminAccess, staffAccess } from "../util/staff-access"
import type { Role } from "../generated"
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server"
import { config, middleware } from "../middleware"
import { NextRequest } from "next/server"

test("the Admissions link is visible only to staff and admins", () => {
    const showAdmissions = (roles: Role[]) =>
        accessibleRoutes(roles).some(({ path }) => path === "/admissions")

    assert.equal(showAdmissions([]), false)
    assert.equal(
        showAdmissions(["USER", "ATTENDEE", "MENTOR", "SPONSOR"]),
        false,
    )
    assert.equal(showAdmissions(["USER", "STAFF"]), true)
    assert.equal(showAdmissions(["ADMIN"]), true)
})

test("only admins can manage reviewer assignments", () => {
    assert.equal(hasAdminAccess(["ADMIN"]), true)
    assert.equal(hasAdminAccess(["STAFF"]), false)
    assert.equal(hasAdminAccess(["STAFF", "MENTOR"]), false)
    assert.equal(hasAdminAccess([]), false)
})

test("admissions authorizes only a verified staff or admin session", async () => {
    for (const role of ["STAFF", "ADMIN", "APPLICANT", "MENTOR", "SPONSOR"]) {
        const access = await staffAccess("session", async (_url, options) => {
            assert.deepEqual(options?.headers, { cookie: "jwt=session" })
            assert.equal(options?.cache, "no-store")
            assert.equal(options?.redirect, "manual")
            return Response.json({ roles: ["USER", role] })
        })
        assert.equal(
            access,
            role === "STAFF" || role === "ADMIN" ? "staff" : "forbidden",
        )
    }
})

test("admissions denies missing, expired, and unverifiable sessions", async () => {
    assert.equal(
        await staffAccess(undefined, async () => {
            assert.fail("Missing sessions should go directly to sign-in")
        }),
        "sign-in",
    )
    assert.equal(
        await staffAccess("expired", async () =>
            Response.json({ error: "TokenExpired" }, { status: 403 }),
        ),
        "sign-in",
    )
    assert.equal(
        await staffAccess("session", async () =>
            Response.redirect("https://example.com", 307),
        ),
        "unavailable",
    )
    assert.equal(
        await staffAccess(
            "session",
            async () => new Response(null, { status: 503 }),
        ),
        "unavailable",
    )
    assert.equal(
        await staffAccess("session", async () =>
            Response.json({ roles: "STAFF" }),
        ),
        "unavailable",
    )
})

test("middleware covers direct admissions routes and leaves email assets public", () => {
    const protectedRoute = (url: string) =>
        unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })

    assert.equal(protectedRoute("/admissions"), true)
    assert.equal(protectedRoute("/admissions/review?id=example"), true)
    assert.equal(protectedRoute("/referrals"), true)
    assert.equal(protectedRoute("/email/assets/banner.png"), false)
    assert.equal(protectedRoute("/account"), false)
})

test("admin pages and navigation are limited to admins, including direct visits", async () => {
    for (const url of ["/email", "/newsletters", "/rsvp-deadlines"]) {
        assert(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url }))
        for (const role of ["STAFF", "ADMIN", "USER"] as const) {
            assert.equal(
                accessibleRoutes([role]).some((r) => r.path === url),
                role === "ADMIN",
            )
            assert.equal(
                await staffAccess(
                    "local",
                    async () => Response.json({ roles: [role] }),
                    url,
                ),
                role === "ADMIN" ? "staff" : "forbidden",
            )
        }
    }
})

test("the staff preview can open sample admissions but cannot open live email tools", async () => {
    const env = process.env
    process.env = {
        ...env,
        NODE_ENV: "development",
        NEXT_PUBLIC_LOCAL_PREVIEW: "true",
    }
    try {
        const visit = (path: string) =>
            middleware(new NextRequest(new URL(path, "http://localhost")))
        assert.equal((await visit("/admissions")).status, 200)
        assert.equal((await visit("/email")).status, 403)
        assert.equal((await visit("/newsletters")).status, 403)
    } finally {
        process.env = env
    }
})
