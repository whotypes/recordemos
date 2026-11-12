import { UserJSON } from "@clerk/backend";
import type { Product } from "autumn-js";
import { v, Validator } from "convex/values";
import { api, internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery, mutation, query, QueryCtx } from "./_generated/server";
import { autumn } from "./autumn";
import { deleteProjectData } from "./project_cleanup";

const publicUserPreview = v.object({
  _id: v.id("users"),
  username: v.string(),
  image: v.string(),
});

export const current = query({
  args: {},
  handler: async (ctx) => {
    return await getCurrentUser(ctx);
  },
});

export const list = query({
  args: {},
  returns: v.array(publicUserPreview),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) {
      throw new Error("Not authenticated");
    }

    const allUsers = await ctx.db.query("users").collect();
    return allUsers.map((u) => ({
      _id: u._id,
      username: u.username,
      image: u.image,
    }));
  },
});

export const search = query({
  args: { query: v.string() },
  returns: v.array(publicUserPreview),
  handler: async (ctx, { query: searchQuery }) => {
    const user = await getCurrentUser(ctx);
    if (!user) {
      throw new Error("Not authenticated");
    }

    const lowerQuery = searchQuery.toLowerCase();
    const allUsers = await ctx.db.query("users").collect();

    return allUsers
      .filter(
        (u) =>
          u.username.toLowerCase().includes(lowerQuery) ||
          u.email.toLowerCase().includes(lowerQuery)
      )
      .map((u) => ({
        _id: u._id,
        username: u.username,
        image: u.image,
      }));
  },
});

export const ensureCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Not authenticated");
    }

    let user = await userByExternalId(ctx, identity.subject);
    if (!user) {
      const email = typeof identity.email === "string"
        ? identity.email
        : typeof identity.emailVerified === "string"
          ? identity.emailVerified
          : "unknown@example.com";
      const username = identity.nickname || identity.name || email.split("@")[0] || "user";
      const image = identity.pictureUrl || "";

      const baseUsername = await generateUniqueUsername(ctx, username);

      const userAttributes = {
        externalId: identity.subject,
        username: baseUsername,
        email,
        image,
        planId: "free" as const,
      };

      const userId = await ctx.db.insert("users", userAttributes);
      user = await ctx.db.get(userId);
    }

    return user;
  },
});

export const getByExternalId = query({
  args: { externalId: v.string() },
  returns: v.union(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      username: v.string(),
      planId: v.union(v.literal("free"), v.literal("pro")),
      email: v.string(),
      image: v.string(),
      externalId: v.string(),
    }),
    v.null()
  ),
  handler: async (ctx, { externalId }) => {
    const user = await getCurrentUser(ctx);
    if (!user) {
      throw new Error("Not authenticated");
    }

    return await userByExternalId(ctx, externalId);
  },
});

export const getByExternalIdInternal = internalQuery({
  args: { externalId: v.string() },
  returns: v.union(
    v.object({
      _id: v.id("users"),
      _creationTime: v.number(),
      username: v.string(),
      planId: v.union(v.literal("free"), v.literal("pro")),
      email: v.string(),
      image: v.string(),
      externalId: v.string(),
    }),
    v.null()
  ),
  handler: async (ctx, { externalId }) => {
    return await userByExternalId(ctx, externalId);
  },
});

export const attachFreePlan = internalAction({
  args: { clerkUserId: v.string() },
  async handler(ctx, { clerkUserId }) {
    try {
      const user = await ctx.runQuery(internal.users.getByExternalIdInternal, {
        externalId: clerkUserId,
      });

      const customerData = user
        ? {
          name: user.username || undefined,
          email: user.email || undefined,
        }
        : undefined;

      const productsResult = await ctx.runAction(api.autumn.listProducts, {});

      if (productsResult.error) {
        console.error(`Failed to list products: ${productsResult.error.message}`);
        return;
      }

      const productsList = productsResult.data?.list;
      if (!productsList) {
        console.error('No products list returned');
        return;
      }

      const freePlan = productsList.find((product: Product) => product.properties?.is_free === true);

      if (freePlan) {
        const attachResult = await autumn.attach(
          { ...ctx, customerId: clerkUserId, customerData },
          {
            productId: freePlan.id,
          },
        );

        if (attachResult.error) {
          if (!attachResult.error.message?.includes("already attached")) {
            console.error(`Failed to attach free plan: ${attachResult.error.message}`);
          }
        }
      } else {
        console.warn(`No free plan found for user ${clerkUserId}`);
      }
    } catch (error) {
      console.error(`Failed to attach free plan to user ${clerkUserId}:`, error);
    }
  },
});

async function generateUniqueUsername(ctx: QueryCtx, baseUsername: string) {
  let username = baseUsername;
  let count = 1;

  // check if username already exists
  while (true) {
    const existing = await ctx.db
      .query("users")
      .withIndex("byUsername", (q) => q.eq("username", username))
      .first();

    if (!existing) {
      break;
    }

    username = `${baseUsername}${count}`;
    count++;
  }

  return username;
}

export const upsertFromClerk = internalMutation({
  args: { data: v.any() as Validator<UserJSON> }, // no runtime validation, trust Clerk
  async handler(ctx, { data }) {
    const baseUsername = data.username ?? data.email_addresses[0].email_address?.split("@")[0] ?? "test";
    const email = data.email_addresses[0].email_address ?? data.external_accounts[0].email_address;
    const image = data.image_url ?? data.external_accounts[0].image_url;
    const username = await generateUniqueUsername(ctx, baseUsername);

    const user = await userByExternalId(ctx, data.id);
    const isNewUser = user === null;

    if (isNewUser) {
      const userAttributes = {
        externalId: data.id,
        username,
        email,
        image,
        planId: "free" as const,
      };
      await ctx.db.insert("users", userAttributes);
    } else {
      const userAttributes = {
        externalId: data.id,
        username,
        email,
        image,
      };
      await ctx.db.patch(user._id, userAttributes);
    }

    return { isNewUser };
  },
});

export const deleteFromClerk = internalMutation({
  args: { clerkUserId: v.string() },
  async handler(ctx, { clerkUserId }) {
    const user = await userByExternalId(ctx, clerkUserId);

    if (user === null) {
      console.warn(
        `Can't delete user, there is none for Clerk user ID: ${clerkUserId}`,
      );
      return;
    }

    const projects = await ctx.db
      .query("projects")
      .withIndex("byOwnerId", (q) => q.eq("ownerId", user._id))
      .collect();

    for (const project of projects) {
      await deleteProjectData(ctx, project._id);
    }

    // delete notifications where user is sender or receiver
    const sentNotifications = await ctx.db
      .query("notifications")
      .withIndex("byFromUser", (q) => q.eq("fromUserId", user._id))
      .collect();

    for (const notification of sentNotifications) {
      await ctx.db.delete(notification._id);
    }

    const receivedNotifications = await ctx.db
      .query("notifications")
      .withIndex("byToUser", (q) => q.eq("toUserId", user._id))
      .collect();

    for (const notification of receivedNotifications) {
      await ctx.db.delete(notification._id);
    }

    // delete any remaining presence records for this user
    const userPresence = await ctx.db
      .query("presence")
      .withIndex("byUser", (q) => q.eq("userId", user._id))
      .collect();

    for (const presence of userPresence) {
      await ctx.db.delete(presence._id);
    }

    // delete from Autumn - pass customerId in context since we don't have auth
    try {
      const autumnResult = await autumn.customers.delete(
        { ...ctx, customerId: clerkUserId }
      );
      if (autumnResult.error) {
        console.error(`Failed to delete customer from Autumn: ${autumnResult.error.message}`);
      }
    } catch (error) {
      console.error(`Failed to delete customer from Autumn:`, error);
    }

    // finally, delete the user record
    await ctx.db.delete(user._id);

    console.log(`Successfully deleted user ${clerkUserId} and all associated data`);
  },
});

export async function getCurrentUserOrThrow(ctx: QueryCtx) {
  const userRecord = await getCurrentUser(ctx);
  if (!userRecord) throw new Error("Can't get current user");
  return userRecord;
}

export async function getCurrentUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    return null;
  }

  const user = await userByExternalId(ctx, identity.subject);

  return user;
}

async function userByExternalId(ctx: QueryCtx, externalId: string) {
  return await ctx.db
    .query("users")
    .withIndex("byExternalId", (q) => q.eq("externalId", externalId))
    .unique();
}