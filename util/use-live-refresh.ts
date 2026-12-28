import { useEffect, useRef } from "react"

/**
 * Re-runs `refresh` every `intervalMs` while the page is open and visible,
 * and once more as soon as a hidden tab becomes visible again.
 *
 * - A tick is skipped while the previous one is still running.
 * - If a tick fails, auto-refresh pauses (so a backend outage doesn't keep
 *   popping error alerts) until the tab is hidden and shown again.
 * - Pass `enabled: false` to pause it, e.g. while a form is open.
 */
export function useLiveRefresh(
    refresh: () => Promise<unknown>,
    intervalMs: number,
    enabled = true,
) {
    const latestRefresh = useRef(refresh)
    useEffect(() => {
        latestRefresh.current = refresh
    }, [refresh])

    useEffect(() => {
        if (!enabled) return

        let inFlight = false
        let paused = false

        const tick = async () => {
            if (inFlight || paused || document.visibilityState !== "visible") {
                return
            }
            inFlight = true
            try {
                await latestRefresh.current()
            } catch (error) {
                paused = true
                console.error("Auto-refresh paused after an error:", error)
            } finally {
                inFlight = false
            }
        }

        const onVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                paused = false
                tick()
            }
        }

        const interval = setInterval(tick, intervalMs)
        document.addEventListener("visibilitychange", onVisibilityChange)
        return () => {
            clearInterval(interval)
            document.removeEventListener("visibilitychange", onVisibilityChange)
        }
    }, [intervalMs, enabled])
}
