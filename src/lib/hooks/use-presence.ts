import { useEffect, useRef } from "react"
import { useMutation } from "convex/react"
import { api } from "../../../convex/_generated/api"
import type { Id } from "../../../convex/_generated/dataModel"

interface UsePresenceOptions {
  projectId: Id<"projects"> | null
  userId: Id<"users"> | null
  username: string
  userImage: string
  currentTimeMs: number
  isPlaying: boolean
  enabled?: boolean
}

export const usePresence = ({
  projectId,
  userId,
  username,
  userImage,
  currentTimeMs,
  isPlaying,
  enabled = true,
}: UsePresenceOptions) => {
  const updatePresence = useMutation(api.presence.updatePresence)
  const removePresence = useMutation(api.presence.removePresence)
  const lastUpdateRef = useRef<number>(0)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    if (!enabled || !projectId || !userId) return

    updatePresence({
      projectId,
      username,
      userImage,
      currentTimeMs,
      isPlaying,
    }).catch(console.error)

    intervalRef.current = setInterval(() => {
      updatePresence({
        projectId,
        username,
        userImage,
        currentTimeMs,
        isPlaying,
      }).catch(console.error)
    }, 2000)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
      if (projectId) {
        removePresence({ projectId }).catch(console.error)
      }
    }
  }, [projectId, userId, username, userImage, enabled])

  useEffect(() => {
    if (!enabled || !projectId || !userId) return

    const now = Date.now()
    if (now - lastUpdateRef.current < 100) return

    lastUpdateRef.current = now
    updatePresence({
      projectId,
      username,
      userImage,
      currentTimeMs,
      isPlaying,
    }).catch(console.error)
  }, [currentTimeMs, isPlaying, projectId, userId, username, userImage, enabled])
}
