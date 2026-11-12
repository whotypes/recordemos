import { v } from "convex/values"
import { mutation, query } from "./_generated/server"
import { hasProjectAccess } from "./auth_helpers"
import { getCurrentUser } from "./users"

const presenceDoc = v.object({
  _id: v.id("presence"),
  _creationTime: v.number(),
  userId: v.id("users"),
  projectId: v.id("projects"),
  username: v.string(),
  userImage: v.string(),
  lastSeenAt: v.number(),
  currentBlockId: v.optional(v.id("timeline_blocks")),
  cursorPosition: v.optional(
    v.object({
      x: v.number(),
      y: v.number(),
    })
  ),
  currentTimeMs: v.optional(v.number()),
  isPlaying: v.optional(v.boolean()),
})

export const updatePresence = mutation({
  args: {
    projectId: v.id("projects"),
    username: v.string(),
    userImage: v.string(),
    currentBlockId: v.optional(v.id("timeline_blocks")),
    cursorPosition: v.optional(
      v.object({
        x: v.number(),
        y: v.number(),
      })
    ),
    currentTimeMs: v.optional(v.number()),
    isPlaying: v.optional(v.boolean()),
  },
  returns: v.id("presence"),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const hasAccess = await hasProjectAccess(ctx, user._id, args.projectId)
    if (!hasAccess) {
      throw new Error("Not authorized to update presence for this project")
    }

    const existing = await ctx.db
      .query("presence")
      .withIndex("byProjectAndUser", (q) =>
        q.eq("projectId", args.projectId).eq("userId", user._id)
      )
      .first()

    const data = {
      userId: user._id,
      projectId: args.projectId,
      username: args.username,
      userImage: args.userImage,
      lastSeenAt: Date.now(),
      currentBlockId: args.currentBlockId,
      cursorPosition: args.cursorPosition,
      currentTimeMs: args.currentTimeMs,
      isPlaying: args.isPlaying,
    }

    if (existing) {
      await ctx.db.patch(existing._id, data)
      return existing._id
    }

    return await ctx.db.insert("presence", data)
  },
})

export const listPresence = query({
  args: {
    projectId: v.id("projects"),
    now: v.number(),
  },
  returns: v.array(presenceDoc),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const hasAccess = await hasProjectAccess(ctx, user._id, args.projectId)
    if (!hasAccess) {
      throw new Error("Not authorized to view presence for this project")
    }

    const fiveMinutesAgo = args.now - 5 * 60 * 1000

    const presenceList = await ctx.db
      .query("presence")
      .withIndex("byProject", (q) => q.eq("projectId", args.projectId))
      .collect()

    return presenceList.filter((p) => p.lastSeenAt > fiveMinutesAgo)
  },
})

export const removePresence = mutation({
  args: {
    projectId: v.id("projects"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const hasAccess = await hasProjectAccess(ctx, user._id, args.projectId)
    if (!hasAccess) {
      throw new Error("Not authorized to remove presence for this project")
    }

    const existing = await ctx.db
      .query("presence")
      .withIndex("byProjectAndUser", (q) =>
        q.eq("projectId", args.projectId).eq("userId", user._id)
      )
      .first()

    if (existing) {
      await ctx.db.delete(existing._id)
    }

    return null
  },
})
