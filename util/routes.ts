import {
    faBell,
    faBriefcase,
    faCalculator,
    faCalendar,
    faCodeBranch,
    faEnvelope,
    faHourglassHalf,
    faMedal,
    faPenToSquare,
    faShoppingCart,
    faUser,
    faUserCheck,
    faUserClock,
    faUserPlus,
    faUserTie,
    faUsers,
} from "@fortawesome/free-solid-svg-icons"
import { usePathname } from "next/navigation"
import { isRouteActive, type NavGroupId } from "./nav-groups"
import type { Role } from "@/generated"
import { hasAdminAccess, hasStaffAccess, requiresAdmin } from "./staff-access"

export const routes = [
    {
        path: "/admissions",
        group: "people" as NavGroupId,
        name: "Admissions",
        staffOnly: true,
        icon: faUsers,
    },
    {
        path: "/referrals",
        group: "people" as NavGroupId,
        name: "Referrals",
        staffOnly: true,
        icon: faUserPlus,
    },
    {
        path: "/rsvp-deadlines",
        group: "people" as NavGroupId,
        name: "RSVP Deadlines",
        icon: faHourglassHalf,
    },
    {
        path: "/notifications",
        group: "event" as NavGroupId,
        name: "Notifications",
        icon: faBell,
    },
    {
        path: "/events",
        group: "event" as NavGroupId,
        name: "Events",
        icon: faCalendar,
    },
    {
        path: "/staff-shifts",
        group: "people" as NavGroupId,
        name: "Staff Shifts",
        icon: faUserClock,
    },
    {
        path: "/mentorship",
        group: "people" as NavGroupId,
        name: "Mentors/Judges",
        icon: faUserTie,
    },
    {
        path: "/newsletters",
        group: "event" as NavGroupId,
        name: "Newsletters",
        icon: faEnvelope,
    },
    {
        path: "/email",
        group: "event" as NavGroupId,
        name: "Email",
        icon: faPenToSquare,
    },
    {
        path: "/shop",
        group: "partners" as NavGroupId,
        name: "Shop",
        icon: faShoppingCart,
    },
    {
        path: "/jobs",
        group: "partners" as NavGroupId,
        name: "Job Postings",
        icon: faBriefcase,
    },
    {
        path: "/sponsors",
        group: "partners" as NavGroupId,
        name: "Sponsors",
        icon: faMedal,
    },
    {
        path: "/attendances",
        group: "people" as NavGroupId,
        name: "Attendances",
        icon: faUserCheck,
    },
    {
        path: "/version",
        group: "system" as NavGroupId,
        name: "Version",
        icon: faCodeBranch,
    },
    {
        path: "/account",
        group: "system" as NavGroupId,
        name: "Account",
        icon: faUser,
    },
    {
        path: "/statistics",
        group: "people" as NavGroupId,
        name: "Attendee Stats",
        icon: faCalculator,
    },
]

export function accessibleRoutes(roles: Role[]) {
    return routes.filter((route) =>
        requiresAdmin(route.path)
            ? hasAdminAccess(roles)
            : !route.staffOnly || hasStaffAccess(roles),
    )
}

export function useRouteOpen(roles: Role[]) {
    const pathname = usePathname()

    for (const route of accessibleRoutes(roles)) {
        if (isRouteActive(pathname, route.path)) {
            return route.name
        }
    }

    return null
}
