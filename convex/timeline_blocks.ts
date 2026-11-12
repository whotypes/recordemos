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
      .query("timeline_blocks")
      .withIndex("byProject", (q) => q.eq("projectId", args.projectId))
      .collect()
  },
})

export const get = query({
  args: { blockId: v.id("timeline_blocks") },
  returns: v.union(
    v.object({
      _id: v.id("timeline_blocks"),
      _creationTime: v.number(),
      projectId: v.id("projects"),
      trackId: v.id("timeline_tracks"),
      assetId: v.optional(v.id("assets")),
      blockType: v.union(
        v.literal("video"),
        v.literal("zoom"),
        v.literal("pan"),
        v.literal("trim"),
        v.literal("text"),
        v.literal("image")
      ),
      startMs: v.number(),
      durationMs: v.number(),
      trimStartMs: v.number(),
      trimEndMs: v.number(),
      zIndex: v.number(),
      transforms: v.object({
        scale: v.number(),
        x: v.number(),
        y: v.number(),
        opacity: v.number(),
        rotation: v.number(),
      }),
      metadata: v.optional(
        v.object({
          label: v.optional(v.string()),
          color: v.optional(v.string()),
          zoomLevel: v.optional(v.number()),
          cropX: v.optional(v.number()),
          cropY: v.optional(v.number()),
          cropW: v.optional(v.number()),
          cropH: v.optional(v.number()),
        })
      ),
      createdAt: v.number(),
    }),
    v.null()
  ),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) {
      return null
    }

    const hasAccess = await hasProjectAccess(ctx, user._id, block.projectId)
    if (!hasAccess) {
      throw new Error("Not authorized to view this project")
    }

    return block
  },
})

export const create = mutation({
  args: {
    projectId: v.id("projects"),
    trackId: v.id("timeline_tracks"),
    assetId: v.optional(v.id("assets")),
    blockType: v.union(
      v.literal("video"),
      v.literal("zoom"),
      v.literal("pan"),
      v.literal("trim"),
      v.literal("text"),
      v.literal("image")
    ),
    startMs: v.number(),
    durationMs: v.number(),
    trimStartMs: v.optional(v.number()),
    trimEndMs: v.optional(v.number()),
    zIndex: v.optional(v.number()),
    transforms: v.optional(
      v.object({
        scale: v.number(),
        x: v.number(),
        y: v.number(),
        opacity: v.number(),
        rotation: v.number(),
      })
    ),
    metadata: v.optional(
      v.object({
        label: v.optional(v.string()),
        color: v.optional(v.string()),
        zoomLevel: v.optional(v.number()),
        cropX: v.optional(v.number()),
        cropY: v.optional(v.number()),
        cropW: v.optional(v.number()),
        cropH: v.optional(v.number()),
      })
    ),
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

    const blockId = await ctx.db.insert("timeline_blocks", {
      projectId: args.projectId,
      trackId: args.trackId,
      assetId: args.assetId,
      blockType: args.blockType,
      startMs: args.startMs,
      durationMs: args.durationMs,
      trimStartMs: args.trimStartMs ?? 0,
      trimEndMs: args.trimEndMs ?? 0,
      zIndex: args.zIndex ?? 0,
      transforms: args.transforms ?? {
        scale: 1,
        x: 0,
        y: 0,
        opacity: 1,
        rotation: 0,
      },
      metadata: args.metadata,
      createdAt: Date.now(),
    })

    await ctx.db.insert("timeline_edits", {
      projectId: args.projectId,
      type: "ADD_BLOCK",
      payload: { blockId, ...args },
      createdAt: Date.now(),
    })

    return blockId
  },
})

export const updatePosition = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    startMs: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) return

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    if (block.startMs === args.startMs) return

    const blocksOnTrack = await ctx.db
      .query("timeline_blocks")
      .withIndex("byTrack", (q) => q.eq("trackId", block.trackId))
      .filter((q) => q.neq(q.field("_id"), args.blockId))
      .collect()

    const newEndMs = args.startMs + block.durationMs

    for (const other of blocksOnTrack) {
      const otherEndMs = other.startMs + other.durationMs

      if (args.startMs < otherEndMs && newEndMs > other.startMs) {
        let adjustedStart = args.startMs < other.startMs
          ? Math.max(0, other.startMs - block.durationMs)
          : otherEndMs

        adjustedStart = Math.max(0, adjustedStart)

        await ctx.db.patch(args.blockId, { startMs: adjustedStart })

        await ctx.db.insert("timeline_edits", {
          projectId: block.projectId,
          type: "MOVE_BLOCK",
          payload: { blockId: args.blockId, startMs: adjustedStart },
          createdAt: Date.now(),
        })
        return
      }
    }

    await ctx.db.patch(args.blockId, {
      startMs: args.startMs,
    })

    await ctx.db.insert("timeline_edits", {
      projectId: block.projectId,
      type: "MOVE_BLOCK",
      payload: { blockId: args.blockId, startMs: args.startMs },
      createdAt: Date.now(),
    })
  },
})

export const updateSize = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    startMs: v.number(),
    durationMs: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) return

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    if (block.startMs === args.startMs && block.durationMs === args.durationMs) return

    const blocksOnTrack = await ctx.db
      .query("timeline_blocks")
      .withIndex("byTrack", (q) => q.eq("trackId", block.trackId))
      .filter((q) => q.neq(q.field("_id"), args.blockId))
      .collect()

    let adjustedStart = args.startMs
    let adjustedDuration = Math.max(200, args.durationMs)
    const newEndMs = adjustedStart + adjustedDuration

    for (const other of blocksOnTrack) {
      const otherEndMs = other.startMs + other.durationMs

      if (adjustedStart < otherEndMs && newEndMs > other.startMs) {
        if (adjustedStart < block.startMs) {
          adjustedStart = Math.max(0, otherEndMs)
          adjustedDuration = block.startMs + block.durationMs - adjustedStart
        } else {
          adjustedDuration = Math.max(200, other.startMs - adjustedStart)
        }
      }
    }

    adjustedDuration = Math.max(200, adjustedDuration)

    await ctx.db.patch(args.blockId, {
      startMs: adjustedStart,
      durationMs: adjustedDuration,
    })

    await ctx.db.insert("timeline_edits", {
      projectId: block.projectId,
      type: "RESIZE_BLOCK",
      payload: { blockId: args.blockId, startMs: adjustedStart, durationMs: adjustedDuration },
      createdAt: Date.now(),
    })
  },
})

export const updateTrim = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    trimStartMs: v.number(),
    trimEndMs: v.number(),
    startMs: v.optional(v.number()),
    durationMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) return

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    const updates: {
      trimStartMs: number
      trimEndMs: number
      startMs?: number
      durationMs?: number
    } = {
      trimStartMs: args.trimStartMs,
      trimEndMs: args.trimEndMs,
    }

    if (args.startMs !== undefined) updates.startMs = args.startMs
    if (args.durationMs !== undefined) updates.durationMs = args.durationMs

    await ctx.db.patch(args.blockId, updates)

    await ctx.db.insert("timeline_edits", {
      projectId: block.projectId,
      type: "TRIM_BLOCK",
      payload: {
        blockId: args.blockId,
        trimStartMs: args.trimStartMs,
        trimEndMs: args.trimEndMs,
        startMs: args.startMs,
        durationMs: args.durationMs
      },
      createdAt: Date.now(),
    })
  },
})

export const updateTransforms = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    transforms: v.object({
      scale: v.number(),
      x: v.number(),
      y: v.number(),
      opacity: v.number(),
      rotation: v.number(),
    }),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) return

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    const current = block.transforms
    if (
      current.scale === args.transforms.scale &&
      current.x === args.transforms.x &&
      current.y === args.transforms.y &&
      current.opacity === args.transforms.opacity &&
      current.rotation === args.transforms.rotation
    ) {
      return
    }

    await ctx.db.patch(args.blockId, {
      transforms: args.transforms,
    })

    await ctx.db.insert("timeline_edits", {
      projectId: block.projectId,
      type: "TRANSFORM_BLOCK",
      payload: { blockId: args.blockId, transforms: args.transforms },
      createdAt: Date.now(),
    })
  },
})

export const updateMetadata = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    metadata: v.object({
      label: v.optional(v.string()),
      color: v.optional(v.string()),
      zoomLevel: v.optional(v.number()),
      cropX: v.optional(v.number()),
      cropY: v.optional(v.number()),
      cropW: v.optional(v.number()),
      cropH: v.optional(v.number()),
    }),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) return

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    const current = block.metadata ?? {}
    const newMetadata = args.metadata
    if (
      current.label === newMetadata.label &&
      current.color === newMetadata.color &&
      current.zoomLevel === newMetadata.zoomLevel &&
      current.cropX === newMetadata.cropX &&
      current.cropY === newMetadata.cropY &&
      current.cropW === newMetadata.cropW &&
      current.cropH === newMetadata.cropH
    ) {
      return
    }

    await ctx.db.patch(args.blockId, {
      metadata: args.metadata,
    })
  },
})

export const remove = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    ripple: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) return

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    // Ripple closes the hole. Otherwise later clips stay where they are.
    if (args.ripple && block.blockType === "video") {
      const clips = await ctx.db.query("timeline_blocks")
        .withIndex("byTrack", q => q.eq("trackId", block.trackId)).collect()
      const after = block.startMs + block.durationMs
      for (const clip of clips) {
        if (clip.blockType !== "video" || clip._id === block._id) continue
        if (clip.startMs < after) continue
        await ctx.db.patch(clip._id, { startMs: clip.startMs - block.durationMs })
      }
    }
    await ctx.db.delete(args.blockId)

    await ctx.db.insert("timeline_edits", {
      projectId: block.projectId,
      type: "DELETE_BLOCK",
      payload: { blockId: args.blockId },
      createdAt: Date.now(),
    })
  },
})

export const duplicate = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    newStartMs: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) throw new Error("Block not found")

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    const newBlockId = await ctx.db.insert("timeline_blocks", {
      projectId: block.projectId,
      trackId: block.trackId,
      assetId: block.assetId,
      blockType: block.blockType,
      startMs: args.newStartMs,
      durationMs: block.durationMs,
      trimStartMs: block.trimStartMs,
      trimEndMs: block.trimEndMs,
      zIndex: block.zIndex,
      transforms: block.transforms,
      metadata: block.metadata,
      createdAt: Date.now(),
    })

    await ctx.db.insert("timeline_edits", {
      projectId: block.projectId,
      type: "DUPLICATE_BLOCK",
      payload: { originalBlockId: args.blockId, newBlockId, newStartMs: args.newStartMs },
      createdAt: Date.now(),
    })

    return newBlockId
  },
})

export const batchUpdate = mutation({
  args: {
    updates: v.array(
      v.object({
        blockId: v.id("timeline_blocks"),
        startMs: v.optional(v.number()),
        durationMs: v.optional(v.number()),
        trimStartMs: v.optional(v.number()),
        trimEndMs: v.optional(v.number()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    for (const update of args.updates) {
      for (const key of ["startMs", "durationMs", "trimStartMs", "trimEndMs"] as const) {
        const value = update[key]
        if (value !== undefined && (!Number.isFinite(value) || value < 0 || (key === "durationMs" && value === 0))) {
          throw new Error("Invalid timeline timing")
        }
      }
    }

    // verify write access for each block's project before updating
    for (const update of args.updates) {
      const block = await ctx.db.get(update.blockId)
      if (block) {
        const canModify = await canModifyProject(ctx, user._id, block.projectId)
        if (!canModify) {
          throw new Error("Not authorized to modify this project")
        }
      }
    }

    for (const update of args.updates) {
      const patches: Partial<{
        startMs: number
        durationMs: number
        trimStartMs: number
        trimEndMs: number
      }> = {}

      if (update.startMs !== undefined) patches.startMs = update.startMs
      if (update.durationMs !== undefined) patches.durationMs = update.durationMs
      if (update.trimStartMs !== undefined) patches.trimStartMs = update.trimStartMs
      if (update.trimEndMs !== undefined) patches.trimEndMs = update.trimEndMs

      await ctx.db.patch(update.blockId, patches)
    }
  },
})

export const split = mutation({
  args: {
    blockId: v.id("timeline_blocks"),
    splitTimeMs: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const block = await ctx.db.get(args.blockId)
    if (!block) return

    const canModify = await canModifyProject(ctx, user._id, block.projectId)
    if (!canModify) {
      throw new Error("Not authorized to modify this project")
    }

    const blockStart = block.startMs
    const blockEnd = block.startMs + block.durationMs

    const minimum = block.blockType === "video" ? 100 : 200
    if (!Number.isFinite(args.splitTimeMs) || args.splitTimeMs - blockStart < minimum || blockEnd - args.splitTimeMs < minimum) {
      throw new Error("Split time must be within block boundaries")
    }

    // 1. Update original block duration
    const firstPartDuration = args.splitTimeMs - blockStart
    await ctx.db.patch(args.blockId, {
      durationMs: firstPartDuration,
      trimEndMs: block.blockType === "video" ? block.trimEndMs + block.durationMs - firstPartDuration : block.trimEndMs,
    })

    // 2. Create new block for the second part
    const secondPartDuration = block.durationMs - firstPartDuration
    const timeOffset = args.splitTimeMs - blockStart

    // For video blocks, we need to adjust trimStart to maintain continuity
    // newTrimStart = oldTrimStart + timeOffset
    const newTrimStart = block.trimStartMs + (block.blockType === "video" ? timeOffset : 0)

    const newBlockId = await ctx.db.insert("timeline_blocks", {
      projectId: block.projectId,
      trackId: block.trackId,
      assetId: block.assetId,
      blockType: block.blockType,
      startMs: args.splitTimeMs,
      durationMs: secondPartDuration,
      trimStartMs: newTrimStart,
      trimEndMs: block.trimEndMs, // Keep original trim end
      zIndex: block.zIndex,
      transforms: block.transforms,
      metadata: block.metadata,
      createdAt: Date.now(),
    })

    await ctx.db.insert("timeline_edits", {
      projectId: block.projectId,
      type: "SPLIT_BLOCK",
      payload: {
        originalBlockId: args.blockId,
        newBlockId,
        splitTimeMs: args.splitTimeMs
      },
      createdAt: Date.now(),
    })

    return newBlockId
  },
})
