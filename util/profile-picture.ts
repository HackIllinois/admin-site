import type { Area } from "react-easy-crop"
import { pictureSize } from "./staff-profile"

const WEBP_QUALITY = 82

/**
 * Crops an image and saves it as a small WebP. Only the pixels are copied, so
 * metadata like the location a photo was taken at is left behind.
 */
export async function toProfilePicture(url: string, crop: Area): Promise<File> {
    const image = new Image()
    image.src = url
    await image.decode()

    const size = pictureSize(crop)
    const canvas = document.createElement("canvas")
    canvas.width = size
    canvas.height = size
    const context = canvas.getContext("2d")!
    context.imageSmoothingQuality = "high"
    context.drawImage(
        image,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        0,
        0,
        size,
        size,
    )

    // Safari can't save WebP by itself, so every browser uses the same encoder
    const { encode } = await import("@jsquash/webp")
    const webp = await encode(context.getImageData(0, 0, size, size), {
        quality: WEBP_QUALITY,
    })
    return new File([webp], "profile-picture.webp", { type: "image/webp" })
}
