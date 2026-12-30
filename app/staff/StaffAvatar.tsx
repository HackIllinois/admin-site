import { Avatar } from "@mui/material"
import type { StaffInfo } from "@/generated"
import { staffName, staffPictureUrl } from "@/util/staff-profile"

/** The profile picture, or the emoji while it can't be shown. */
export default function StaffAvatar({
    staff,
    size,
}: {
    staff: StaffInfo
    size: number
}) {
    return (
        <Avatar
            src={staffPictureUrl(staff.profilePictureId)}
            alt={staffName(staff)}
            sx={{
                width: size,
                height: size,
                fontSize: size / 2,
                bgcolor: "var(--selected-bg)",
            }}
        >
            {staff.emoji}
        </Avatar>
    )
}
