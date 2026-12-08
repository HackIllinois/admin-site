export function localPreviewEnabled(
    nodeEnv = process.env.NODE_ENV,
    flag = process.env.NEXT_PUBLIC_LOCAL_PREVIEW,
) {
    return nodeEnv === "development" && flag === "true"
}
