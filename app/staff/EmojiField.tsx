"use client"

import { Button, Popover, Skeleton } from "@mui/material"
import dynamic from "next/dynamic"
import { useState } from "react"

const PICKER_SIZE = { width: 340, height: 400 }

// The emoji list is large, so it only loads once the picker is opened
const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
    ssr: false,
    loading: () => <Skeleton variant="rectangular" {...PICKER_SIZE} />,
})

export default function EmojiField({
    value,
    disabled,
    onChange,
}: {
    value: string
    disabled: boolean
    onChange: (emoji: string) => void
}) {
    const [anchor, setAnchor] = useState<HTMLElement | null>(null)

    return (
        <>
            <Button
                variant="outlined"
                color="inherit"
                disabled={disabled}
                aria-haspopup="dialog"
                aria-label={value ? `Emoji: ${value}. Change` : "Choose emoji"}
                onClick={(event) => setAnchor(event.currentTarget)}
                sx={{ height: 40, justifyContent: "flex-start" }}
            >
                {value ? (
                    <>
                        <span style={{ fontSize: 22, marginRight: 10 }}>
                            {value}
                        </span>
                        Change emoji
                    </>
                ) : (
                    "Choose emoji"
                )}
            </Button>
            <Popover
                open={anchor !== null}
                anchorEl={anchor}
                onClose={() => setAnchor(null)}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
            >
                <EmojiPicker
                    {...PICKER_SIZE}
                    previewConfig={{ showPreview: false }}
                    onEmojiClick={({ emoji }) => {
                        onChange(emoji)
                        setAnchor(null)
                    }}
                />
            </Popover>
        </>
    )
}
