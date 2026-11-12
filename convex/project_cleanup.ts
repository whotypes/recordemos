import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { r2 } from "./r2";

export async function deleteProjectData(
  ctx: MutationCtx,
  projectId: Id<"projects">,
): Promise<void> {
  const assets = await ctx.db
    .query("assets")
    .withIndex("byProject", (q) => q.eq("projectId", projectId))
    .collect();

  for (const asset of assets) {
    try {
      await r2.deleteObject(ctx, asset.objectKey);
    } catch (error) {
      console.error(`Failed to delete R2 object ${asset.objectKey}:`, error);
    }
    await ctx.db.delete(asset._id);
  }

  const timelineBlocks = await ctx.db
    .query("timeline_blocks")
    .withIndex("byProject", (q) => q.eq("projectId", projectId))
    .collect();

  for (const block of timelineBlocks) {
    await ctx.db.delete(block._id);
  }

  const timelineTracks = await ctx.db
    .query("timeline_tracks")
    .withIndex("byProject", (q) => q.eq("projectId", projectId))
    .collect();

  for (const track of timelineTracks) {
    await ctx.db.delete(track._id);
  }

  const timelineEdits = await ctx.db
    .query("timeline_edits")
    .withIndex("byProject", (q) => q.eq("projectId", projectId))
    .collect();

  for (const edit of timelineEdits) {
    await ctx.db.delete(edit._id);
  }

  const projectSettings = await ctx.db
    .query("project_settings")
    .withIndex("byProject", (q) => q.eq("projectId", projectId))
    .collect();

  for (const settings of projectSettings) {
    await ctx.db.delete(settings._id);
  }

  const presenceRecords = await ctx.db
    .query("presence")
    .withIndex("byProject", (q) => q.eq("projectId", projectId))
    .collect();

  for (const presence of presenceRecords) {
    await ctx.db.delete(presence._id);
  }

  const projectNotifications = await ctx.db
    .query("notifications")
    .withIndex("byProject", (q) => q.eq("projectId", projectId))
    .collect();

  for (const notification of projectNotifications) {
    await ctx.db.delete(notification._id);
  }

  await ctx.db.delete(projectId);
}
