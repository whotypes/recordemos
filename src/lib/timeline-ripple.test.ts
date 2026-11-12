import { describe, expect, it } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import {
	diffBlockTimings,
	placeVideoClip,
	relocateVideoClip,
	removeBlockAndRipple,
	snapMoveStartMs,
	timelineToSourceMs,
	trimVideoEdge,
} from "./timeline-ripple";
import type { ConvexTimelineBlock } from "./types/timeline";

const block = (
	id: string,
	startMs: number,
	durationMs: number,
	trimStartMs = 0,
	blockType: ConvexTimelineBlock["blockType"] = "video",
	trimEndMs = 0,
): ConvexTimelineBlock => ({
	_id: id as Id<"timeline_blocks">,
	_creationTime: 0,
	projectId: "p" as Id<"projects">,
	trackId: "t" as Id<"timeline_tracks">,
	assetId: "a" as Id<"assets">,
	blockType,
	startMs,
	durationMs,
	trimStartMs,
	trimEndMs,
	zIndex: 0,
	transforms: { scale: 1, x: 0, y: 0, opacity: 1, rotation: 0 },
	createdAt: 0,
});

const starts = (blocks: ConvexTimelineBlock[]) =>
	Object.fromEntries(
		blocks
			.filter((item) => item.blockType === "video")
			.map((item) => [item._id, item.startMs]),
	);

describe("free video placement", () => {
	it("trims the in-point without moving the out-point or the next clip", () => {
		const blocks = [block("a", 0, 4000), block("b", 4000, 6000, 4000)];
		const next = trimVideoEdge(blocks, "b", "start", 1500, 10000, false);
		expect(starts(next)).toEqual({ a: 0, b: 5500 });
		const b = next.find((item) => item._id === "b");
		expect(b?.trimStartMs).toBe(5500);
		expect(b?.durationMs).toBe(4500);
		expect(b?.trimEndMs).toBe(0);
	});

	it("opens a gap when the out-point is trimmed back", () => {
		const blocks = [block("a", 0, 4000), block("b", 4000, 6000, 4000)];
		const next = trimVideoEdge(blocks, "a", "end", -1000, 10000, false);
		expect(starts(next)).toEqual({ a: 0, b: 4000 });
		const a = next.find((item) => item._id === "a");
		expect(a?.durationMs).toBe(3000);
		expect(a?.trimEndMs).toBe(7000);
	});

	it("stops an out-point on the next clip until ripple is on", () => {
		const blocks = [
			block("a", 0, 4000, 0, "video", 6000),
			block("b", 4000, 2000),
		];
		const blocked = trimVideoEdge(blocks, "a", "end", 3000, 10000, false);
		expect(blocked.find((item) => item._id === "a")?.durationMs).toBe(4000);

		const pushed = trimVideoEdge(blocks, "a", "end", 1000, 10000, true);
		expect(pushed.find((item) => item._id === "a")?.durationMs).toBe(5000);
		expect(starts(pushed)).toEqual({ a: 0, b: 5000 });
	});

	it("moves one clip and leaves the gap behind it", () => {
		const blocks = [block("a", 0, 4000), block("b", 4000, 6000, 4000)];
		const next = placeVideoClip(blocks, "b", 7000);
		expect(starts(next)).toEqual({ a: 0, b: 7000 });
	});

	it("lands on the near side of a clip instead of overlapping it", () => {
		const blocks = [block("a", 0, 2000), block("b", 2000, 2000)];
		expect(starts(placeVideoClip(blocks, "b", 1500))).toEqual({
			a: 0,
			b: 2000,
		});
		expect(starts(placeVideoClip(blocks, "a", 3000))).toEqual({
			a: 4000,
			b: 2000,
		});
	});

	it("slides later clips with the one being dragged when ripple is on", () => {
		const blocks = [
			block("a", 0, 1000),
			block("b", 1000, 2000),
			block("c", 3000, 1000),
		];
		const next = relocateVideoClip(blocks, "b", 2500, true);
		expect(starts(next)).toEqual({ a: 0, b: 2500, c: 4500 });
	});

	it("leaves a hole when a clip is deleted, and closes it when ripple is on", () => {
		const blocks = [
			block("a", 0, 1000),
			block("b", 3000, 2000),
			block("c", 5000, 1000),
			block("z", 5000, 1500, 0, "zoom"),
		];
		expect(starts(blocks.filter((item) => item._id !== "b"))).toEqual({
			a: 0,
			c: 5000,
		});
		const next = removeBlockAndRipple(blocks, "b");
		expect(starts(next)).toEqual({ a: 0, c: 3000 });
		expect(next.find((item) => item._id === "z")?.startMs).toBe(5000);
	});

	it("diffs only the timing fields that changed", () => {
		const before = [block("a", 0, 1000), block("b", 2000, 1000, 1000)];
		const after = placeVideoClip(before, "b", 3500);
		expect(diffBlockTimings(before, after)).toEqual([
			{ blockId: "b", startMs: 3500 },
		]);
	});

	it("maps timeline time into source time and treats a gap as empty", () => {
		const blocks = [block("a", 0, 1000, 500), block("b", 2000, 1000, 4000)];
		expect(timelineToSourceMs(blocks, 250)).toBe(750);
		expect(timelineToSourceMs(blocks, 1500)).toBeNull();
		expect(timelineToSourceMs(blocks, 2500)).toBe(4500);
	});

	it("snaps a moving clip's nearer edge", () => {
		expect(snapMoveStartMs(980, 1000, [0, 2000], 50)).toBe(1000);
		expect(snapMoveStartMs(1900, 1000, [0, 3000], 150)).toBe(2000);
		expect(snapMoveStartMs(1200, 1000, [0], 50)).toBe(1200);
	});
});
