import { v } from "convex/values"
import { mutation, query } from "./_generated/server"
import { canModifyProject, hasProjectAccess } from "./auth_helpers"
import { getCurrentUser } from "./users"

export const list = query({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const hasAccess = await hasProjectAccess(ctx, user._id, args.projectId)
    if (!hasAccess) {
      throw new Error("Not authorized to view this project")
    }

    return await ctx.db
      .query("timeline_tracks")
      .withIndex("byProject", (q) => q.eq("projectId", args.projectId))
      .order("asc")
      .collect()
  },
})

export const create = mutation({
  args: {
    projectId: v.id("projects"),
    kind: v.union(v.literal("video"), v.literal("overlay")),
    order: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const canModify = await canModifyProject(ctx, user._id, args.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    return await ctx.db.insert("timeline_tracks", {
      projectId: args.projectId,
      kind: args.kind,
      order: args.order,
    })
  },
})

export const initializeDefaultTracks = mutation({
  args: { projectId: v.id("projects") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const canModify = await canModifyProject(ctx, user._id, args.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    const existing = await ctx.db
      .query("timeline_tracks")
      .withIndex("byProject", (q) => q.eq("projectId", args.projectId))
      .first()

    if (existing) {
      return { videoTrackId: existing._id, overlayTrackId: existing._id }
    }

    const videoTrackId = await ctx.db.insert("timeline_tracks", {
      projectId: args.projectId,
      kind: "video",
      order: 0,
    })

    const overlayTrackId = await ctx.db.insert("timeline_tracks", {
      projectId: args.projectId,
      kind: "overlay",
      order: 1,
    })

    return { videoTrackId, overlayTrackId }
  },
})

export const remove = mutation({
  args: { trackId: v.id("timeline_tracks") },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const track = await ctx.db.get(args.trackId)
    if (!track) return

    const canModify = await canModifyProject(ctx, user._id, track.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    await ctx.db.delete(args.trackId)
  },
})
