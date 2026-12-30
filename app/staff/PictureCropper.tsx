"use client"

import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Slider,
} from "@mui/material"
import { useEffect, useState } from "react"
import Cropper, { type Area } from "react-easy-crop"
import { toProfilePicture } from "@/util/profile-picture"
import styles from "./style.module.scss"

const MAX_ZOOM = 4

export default function PictureCropper({
    photo,
    onClose,
    onCropped,
}: {
    photo: File
    onClose: () => void
    onCropped: (picture: File) => void
}) {
    const [url, setUrl] = useState<string>()
    const [position, setPosition] = useState({ x: 0, y: 0 })
    const [zoom, setZoom] = useState(1)
    const [crop, setCrop] = useState<Area | null>(null)
    const [working, setWorking] = useState(false)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        const created = URL.createObjectURL(photo)
        setUrl(created)
        return () => URL.revokeObjectURL(created)
    }, [photo])

    const finish = async () => {
        if (!url || !crop) return
        setWorking(true)
        try {
            onCropped(await toProfilePicture(url, crop))
        } catch (caught) {
            console.error("Failed to process the picture:", caught)
            setError("Could not process this image. Please try another one.")
            setWorking(false)
        }
    }

    return (
        <Dialog
            open
            onClose={(_event, reason) => {
                if (reason === "escapeKeyDown" && !working) onClose()
            }}
            maxWidth="sm"
            fullWidth
            aria-labelledby="crop-heading"
        >
            <DialogTitle id="crop-heading">Crop your picture</DialogTitle>
            <DialogContent dividers>
                {error ? (
                    <Alert severity="error">{error}</Alert>
                ) : (
                    <>
                        <div className={styles.cropArea}>
                            {url && (
                                <Cropper
                                    image={url}
                                    crop={position}
                                    zoom={zoom}
                                    maxZoom={MAX_ZOOM}
                                    aspect={1}
                                    cropShape="round"
                                    showGrid={false}
                                    onCropChange={setPosition}
                                    onZoomChange={setZoom}
                                    onCropComplete={(_percent, pixels) =>
                                        setCrop(pixels)
                                    }
                                    mediaProps={{
                                        onError: () =>
                                            setError(
                                                "This browser can't open that image. Please try a JPEG or PNG.",
                                            ),
                                    }}
                                />
                            )}
                        </div>
                        <Slider
                            aria-label="Zoom"
                            value={zoom}
                            min={1}
                            max={MAX_ZOOM}
                            step={0.05}
                            onChange={(_event, value) =>
                                setZoom(value as number)
                            }
                        />
                        <p className={styles.cropHint}>
                            Drag to move. Location and other hidden details are
                            removed from the photo.
                        </p>
                    </>
                )}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose} disabled={working} color="inherit">
                    Cancel
                </Button>
                <Button
                    onClick={finish}
                    disabled={working || !crop || error !== null}
                    variant="contained"
                >
                    {working ? "Processing…" : "Use picture"}
                </Button>
            </DialogActions>
        </Dialog>
    )
}
