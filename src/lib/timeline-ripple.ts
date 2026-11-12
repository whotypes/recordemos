import type { ConvexTimelineBlock } from "./types/timeline";

export const MIN_CLIP_DURATION_MS = 100;
export const MIN_OVERLAY_DURATION_MS = 200;

export type TrimEdge = "start" | "end";

export type BlockTimingPatch = Partial<
	Pick<
		ConvexTimelineBlock,
		"startMs" | "durationMs" | "trimStartMs" | "trimEndMs"
	>
>;

export interface BlockTimingUpdate extends BlockTimingPatch {
	blockId: ConvexTimelineBlock["_id"];
}

const TIMING_KEYS = [
	"startMs",
	"durationMs",
	"trimStartMs",
	"trimEndMs",
] as const;

const clamp = (value: number, min: number, max: number) =>
	Math.min(max, Math.max(min, value));

export const isVideoBlock = (block: ConvexTimelineBlock) =>
	block.blockType === "video";

/** Video clips in playback order. */
export const getVideoClips = (
	blocks: ConvexTimelineBlock[],
): ConvexTimelineBlock[] =>
	blocks
		.filter(isVideoBlock)
		.sort((a, b) => a.startMs - b.startMs || a._creationTime - b._creationTime);

export const getContentEndMs = (blocks: ConvexTimelineBlock[]): number =>
	blocks.reduce(
		(end, block) =>
			isVideoBlock(block)
				? Math.max(end, block.startMs + block.durationMs)
				: end,
		0,
	);

/**
 * Length of the source media backing a clip. we prefer the decoded media
 * duration, and fall back to what the clip itself knows about (in-point,
 * visible length and the amount trimmed off the end).
 */
export const getSourceDurationMs = (
	block: ConvexTimelineBlock,
	mediaDurationMs: number,
): number => {
	const fromBlock = block.trimStartMs + block.durationMs + block.trimEndMs;
	return mediaDurationMs > 0 ? mediaDurationMs : fromBlock;
};

const rangesOverlap = (
	startMs: number,
	durationMs: number,
	other: ConvexTimelineBlock,
) =>
	startMs < other.startMs + other.durationMs &&
	startMs + durationMs > other.startMs;

const previousLimitMs = (
	clip: ConvexTimelineBlock,
	others: ConvexTimelineBlock[],
) =>
	others.reduce((limit, other) => {
		const otherEnd = other.startMs + other.durationMs;
		return otherEnd <= clip.startMs ? Math.max(limit, otherEnd) : limit;
	}, 0);

const nextLimitMs = (
	clip: ConvexTimelineBlock,
	others: ConvexTimelineBlock[],
) =>
	others.reduce(
		(limit, other) =>
			other.startMs >= clip.startMs + clip.durationMs
				? Math.min(limit, other.startMs)
				: limit,
		Number.POSITIVE_INFINITY,
	);

const shiftTail = (
	blocks: ConvexTimelineBlock[],
	fromMs: number,
	deltaMs: number,
	excludeId: string,
) => {
	if (deltaMs === 0) return blocks;
	return blocks.map((block) => {
		if (!isVideoBlock(block) || block._id === excludeId) return block;
		if (block.startMs < fromMs) return block;
		return { ...block, startMs: block.startMs + deltaMs };
	});
};

const replaceClip = (
	blocks: ConvexTimelineBlock[],
	clip: ConvexTimelineBlock,
) => blocks.map((block) => (block._id === clip._id ? clip : block));

/** Apply timing to one block and keep a video clip's trim-out in sync. */
export const applyVideoTiming = (
	blocks: ConvexTimelineBlock[],
	blockId: string,
	patch: BlockTimingPatch,
	mediaDurationMs: number,
): ConvexTimelineBlock[] =>
	blocks.map((block) => {
		if (block._id !== blockId) return block;
		if (!isVideoBlock(block)) return { ...block, ...patch };
		const sourceMs = getSourceDurationMs(block, mediaDurationMs);
		const startMs = patch.startMs ?? block.startMs;
		const trimStartMs = patch.trimStartMs ?? block.trimStartMs;
		const durationMs = patch.durationMs ?? block.durationMs;
		const trimEndMs =
			patch.trimEndMs ?? Math.max(0, sourceMs - trimStartMs - durationMs);
		return { ...block, startMs, durationMs, trimStartMs, trimEndMs };
	});

/**
 * Drag one edge. The other edge stays put, and the clip stops at its
 * neighbors unless ripple is on — then later clips follow the out-point.
 */
export const trimVideoEdge = (
	blocks: ConvexTimelineBlock[],
	blockId: string,
	edge: TrimEdge,
	deltaMs: number,
	mediaDurationMs: number,
	ripple: boolean,
): ConvexTimelineBlock[] => {
	const clip = blocks.find((block) => block._id === blockId);
	if (!clip || !isVideoBlock(clip)) return blocks;

	const others = getVideoClips(blocks).filter((other) => other._id !== blockId);
	const sourceMs = getSourceDurationMs(clip, mediaDurationMs);
	const start = clip.startMs;
	const end = start + clip.durationMs;

	if (edge === "start") {
		const minStart = Math.max(
			previousLimitMs(clip, others),
			start - clip.trimStartMs,
		);
		const maxStart = end - MIN_CLIP_DURATION_MS;
		if (minStart > maxStart) return blocks;
		const nextStart = clamp(Math.round(start + deltaMs), minStart, maxStart);
		const applied = nextStart - start;
		if (applied === 0) return blocks;
		const durationMs = clip.durationMs - applied;
		const trimStartMs = clip.trimStartMs + applied;
		return replaceClip(blocks, {
			...clip,
			startMs: nextStart,
			durationMs,
			trimStartMs,
			trimEndMs: Math.max(0, sourceMs - trimStartMs - durationMs),
		});
	}

	if (edge === "end") {
		const maxBySource = start + Math.max(0, sourceMs - clip.trimStartMs);
		const neighborEnd = nextLimitMs(clip, others);
		const maxEnd = ripple ? maxBySource : Math.min(neighborEnd, maxBySource);
		const minEnd = start + MIN_CLIP_DURATION_MS;
		if (minEnd > maxEnd) return blocks;
		const nextEnd = clamp(Math.round(end + deltaMs), minEnd, maxEnd);
		const applied = nextEnd - end;
		if (applied === 0) return blocks;
		const durationMs = clip.durationMs + applied;
		const trimmed = replaceClip(blocks, {
			...clip,
			durationMs,
			trimEndMs: Math.max(0, sourceMs - clip.trimStartMs - durationMs),
		});
		return ripple ? shiftTail(trimmed, end, applied, blockId) : trimmed;
	}

	const unhandled: never = edge;
	return unhandled;
};

/** Drop a clip on an empty time, or on the near side of a clip it lands on. */
export const placeVideoClip = (
	blocks: ConvexTimelineBlock[],
	blockId: string,
	desiredStartMs: number,
): ConvexTimelineBlock[] => {
	const clip = blocks.find((block) => block._id === blockId);
	if (!clip || !isVideoBlock(clip)) return blocks;

	const durationMs = clip.durationMs;
	const others = getVideoClips(blocks).filter((other) => other._id !== blockId);
	let startMs = Math.max(0, Math.round(desiredStartMs));

	for (let pass = 0; pass < others.length; pass++) {
		const hit = others.find((other) =>
			rangesOverlap(startMs, durationMs, other),
		);
		if (!hit) break;
		const placeBefore =
			startMs + durationMs / 2 < hit.startMs + hit.durationMs / 2;
		startMs = placeBefore
			? Math.max(0, hit.startMs - durationMs)
			: hit.startMs + hit.durationMs;
	}

	const ordered = [...others].sort((a, b) => a.startMs - b.startMs);
	for (const other of ordered) {
		if (rangesOverlap(startMs, durationMs, other)) {
			startMs = other.startMs + other.durationMs;
		}
	}

	if (startMs === clip.startMs) return blocks;
	return replaceClip(blocks, { ...clip, startMs });
};

/**
 * Move one clip. With ripple, later clips keep their spacing behind it.
 * Without ripple, the clip can pass another clip and leave a gap.
 */
export const relocateVideoClip = (
	blocks: ConvexTimelineBlock[],
	blockId: string,
	desiredStartMs: number,
	ripple: boolean,
): ConvexTimelineBlock[] => {
	const clip = blocks.find((block) => block._id === blockId);
	if (!clip || !isVideoBlock(clip)) return blocks;
	if (!ripple) return placeVideoClip(blocks, blockId, desiredStartMs);

	const others = getVideoClips(blocks).filter((other) => other._id !== blockId);
	const startMs = Math.max(
		previousLimitMs(clip, others),
		Math.round(desiredStartMs),
	);
	const deltaMs = startMs - clip.startMs;
	if (deltaMs === 0) return blocks;
	const moved = replaceClip(blocks, { ...clip, startMs });
	return shiftTail(moved, clip.startMs + clip.durationMs, deltaMs, blockId);
};

/** Delete a block. Ripple closes the hole by pulling later video clips left. */
export const removeBlockAndRipple = (
	blocks: ConvexTimelineBlock[],
	blockId: string,
): ConvexTimelineBlock[] => {
	const removed = blocks.find((block) => block._id === blockId);
	const remaining = blocks.filter((block) => block._id !== blockId);
	if (!removed || !isVideoBlock(removed)) return remaining;
	return shiftTail(
		remaining,
		removed.startMs + removed.durationMs,
		-removed.durationMs,
		blockId,
	);
};

/** Timing fields that changed between two versions of the same block set. */
export const diffBlockTimings = (
	before: ConvexTimelineBlock[],
	after: ConvexTimelineBlock[],
): BlockTimingUpdate[] => {
	const previous = new Map(before.map((block) => [block._id, block]));
	const updates: BlockTimingUpdate[] = [];

	for (const block of after) {
		const prev = previous.get(block._id);
		if (!prev) continue;

		const update: BlockTimingUpdate = { blockId: block._id };
		let changed = false;
		for (const key of TIMING_KEYS) {
			if (prev[key] !== block[key]) {
				update[key] = block[key];
				changed = true;
			}
		}
		if (changed) updates.push(update);
	}

	return updates;
};

/** Maps a timeline position to a position inside the source media. */
export const timelineToSourceMs = (
	blocks: ConvexTimelineBlock[],
	timeMs: number,
): number | null => {
	const clip = getVideoClips(blocks).find(
		(candidate) =>
			timeMs >= candidate.startMs &&
			timeMs < candidate.startMs + candidate.durationMs,
	);
	if (!clip) return null;
	return clip.trimStartMs + (timeMs - clip.startMs);
};

/** Pull `timeMs` to the nearest target within `thresholdMs`. */
export const snapTimeMs = (
	timeMs: number,
	targets: readonly number[],
	thresholdMs: number,
): number => {
	if (thresholdMs <= 0) return timeMs;
	let snapped = timeMs;
	let best = thresholdMs;
	for (const target of targets) {
		const distance = Math.abs(target - timeMs);
		if (distance <= best) {
			best = distance;
			snapped = target;
		}
	}
	return snapped;
};

/** Snap whichever edge of a moving clip is closer to a target. */
export const snapMoveStartMs = (
	startMs: number,
	durationMs: number,
	targets: readonly number[],
	thresholdMs: number,
): number => {
	const snappedStart = snapTimeMs(startMs, targets, thresholdMs);
	const endMs = startMs + durationMs;
	const snappedEnd = snapTimeMs(endMs, targets, thresholdMs);
	const startMoved = snappedStart !== startMs;
	const endMoved = snappedEnd !== endMs;
	if (startMoved && !endMoved) return Math.max(0, snappedStart);
	if (endMoved && !startMoved) return Math.max(0, snappedEnd - durationMs);
	if (startMoved && endMoved) {
		return Math.abs(snappedEnd - endMs) < Math.abs(snappedStart - startMs)
			? Math.max(0, snappedEnd - durationMs)
			: Math.max(0, snappedStart);
	}
	return Math.max(0, startMs);
};
