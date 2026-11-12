import { v } from "convex/values"
import { mutation, query } from "./_generated/server"
import { canModifyProject } from "./auth_helpers"
import { getCurrentUser } from "./users"

const notificationStatus = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("rejected")
)

const enrichedNotification = v.object({
  _id: v.id("notifications"),
  _creationTime: v.number(),
  toUserId: v.id("users"),
  fromUserId: v.id("users"),
  projectId: v.id("projects"),
  status: notificationStatus,
  createdAt: v.number(),
  fromUser: v.union(
    v.object({
      _id: v.id("users"),
      username: v.string(),
      email: v.string(),
      image: v.string(),
    }),
    v.null()
  ),
  project: v.union(
    v.object({
      _id: v.id("projects"),
      name: v.string(),
    }),
    v.null()
  ),
  isOnline: v.boolean(),
})

export const sendInvite = mutation({
  args: {
    toUserId: v.id("users"),
    projectId: v.id("projects"),
  },
  returns: v.id("notifications"),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const canModify = await canModifyProject(ctx, user._id, args.projectId)
    if (!canModify) {
      throw new Error("Only the project owner can send invites")
    }

    if (args.toUserId === user._id) {
      throw new Error("Cannot invite yourself")
    }

    const toUser = await ctx.db.get(args.toUserId)
    if (!toUser) {
      throw new Error("User not found")
    }

    const existing = await ctx.db
      .query("notifications")
      .withIndex("byToUserAndStatus", (q) =>
        q.eq("toUserId", args.toUserId).eq("status", "pending")
      )
      .filter((q) =>
        q.and(
          q.eq(q.field("fromUserId"), user._id),
          q.eq(q.field("projectId"), args.projectId)
        )
      )
      .first()

    if (existing) {
      return existing._id
    }

    return await ctx.db.insert("notifications", {
      toUserId: args.toUserId,
      fromUserId: user._id,
      projectId: args.projectId,
      status: "pending",
      createdAt: Date.now(),
    })
  },
})

export const list = query({
  args: { now: v.number() },
  returns: v.array(enrichedNotification),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const notifications = await ctx.db
      .query("notifications")
      .withIndex("byToUser", (q) => q.eq("toUserId", user._id))
      .order("desc")
      .take(50)

    const fiveMinutesAgo = args.now - 5 * 60 * 1000

    return await Promise.all(
      notifications.map(async (notification) => {
        const fromUser = await ctx.db.get(notification.fromUserId)
        const project = await ctx.db.get(notification.projectId)

        const presence = await ctx.db
          .query("presence")
          .withIndex("byUser", (q) => q.eq("userId", notification.fromUserId))
          .first()

        const isOnline = !!presence && presence.lastSeenAt > fiveMinutesAgo

        return {
          ...notification,
          fromUser: fromUser
            ? {
                _id: fromUser._id,
                username: fromUser.username,
                email: fromUser.email,
                image: fromUser.image,
              }
            : null,
          project: project
            ? {
                _id: project._id,
                name: project.name,
              }
            : null,
          isOnline,
        }
      })
    )
  },
})

export const listPending = query({
  args: { now: v.number() },
  returns: v.array(enrichedNotification),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const notifications = await ctx.db
      .query("notifications")
      .withIndex("byToUserAndStatus", (q) =>
        q.eq("toUserId", user._id).eq("status", "pending")
      )
      .order("desc")
      .collect()

    const fiveMinutesAgo = args.now - 5 * 60 * 1000

    return await Promise.all(
      notifications.map(async (notification) => {
        const fromUser = await ctx.db.get(notification.fromUserId)
        const project = await ctx.db.get(notification.projectId)

        const presence = await ctx.db
          .query("presence")
          .withIndex("byUser", (q) => q.eq("userId", notification.fromUserId))
          .first()

        const isOnline = !!presence && presence.lastSeenAt > fiveMinutesAgo

        return {
          ...notification,
          fromUser: fromUser
            ? {
                _id: fromUser._id,
                username: fromUser.username,
                email: fromUser.email,
                image: fromUser.image,
              }
            : null,
          project: project
            ? {
                _id: project._id,
                name: project.name,
              }
            : null,
          isOnline,
        }
      })
    )
  },
})

export const acceptInvite = mutation({
  args: { notificationId: v.id("notifications") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const notification = await ctx.db.get(args.notificationId)
    if (!notification) {
      throw new Error("Notification not found")
    }

    if (notification.toUserId !== user._id) {
      throw new Error("Not authorized to accept this invite")
    }

    await ctx.db.patch(args.notificationId, { status: "accepted" })
    return null
  },
})

export const rejectInvite = mutation({
  args: { notificationId: v.id("notifications") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const notification = await ctx.db.get(args.notificationId)
    if (!notification) {
      throw new Error("Notification not found")
    }

    if (notification.toUserId !== user._id) {
      throw new Error("Not authorized to reject this invite")
    }

    await ctx.db.patch(args.notificationId, { status: "rejected" })
    return null
  },
})

export const remove = mutation({
  args: { notificationId: v.id("notifications") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await getCurrentUser(ctx)
    if (!user) {
      throw new Error("Not authenticated")
    }

    const notification = await ctx.db.get(args.notificationId)
    if (!notification) {
      throw new Error("Notification not found")
    }

    if (notification.toUserId !== user._id) {
      throw new Error("Not authorized to remove this notification")
    }

    await ctx.db.delete(args.notificationId)
    return null
  },
})
