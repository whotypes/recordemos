import { useCompositionStore } from "@/lib/composition-store";
import { useLocalTimelineStore } from "@/lib/local-timeline-store";
import { usePlayheadStore } from "@/lib/playhead-store";
import { getSessionMode, isLocalTimelineMode } from "@/lib/session-mode";
import { useTimelineBlocksStore } from "@/lib/timeline-blocks-store";
import {
	type BlockTimingPatch,
	applyVideoTiming,
	diffBlockTimings,
	getContentEndMs,
	getVideoClips,
	MIN_OVERLAY_DURATION_MS,
	MIN_CLIP_DURATION_MS,
	relocateVideoClip,
	removeBlockAndRipple,
} from "@/lib/timeline-ripple";
import {
	computeValidGaps,
	constrainToValidGaps,
} from "@/lib/timeline-gap-solver";
import {
	type BlockData,
	type ConvexTimelineBlock,
	type TimelineBlockMetadata,
	convexBlockToTimelineBlock,
} from "@/lib/types/timeline";
import { isValidDuration } from "@/lib/video-metadata";
import { useVideoPlayerStore } from "@/lib/video-player-store";
import { useAuth } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

const NEW_OVERLAY_DURATION_MS = 1500;

export type OverlayBlockType = "zoom" | "pan";

const EMPTY_BLOCKS: ConvexTimelineBlock[] = [];

const toBlockId = (blockId: string) => blockId as Id<"timeline_blocks">;

export const useTimelineBlocks = (
	projectId: Id<"projects"> | null,
	selectedBlock: string | null,
	setSelectedBlock: (id: string | null) => void,
	onLastVideoClipDelete?: () => void,
) => {
	const { setCurrentProjectId } = useTimelineBlocksStore();
	const updateBlocks = useCompositionStore((state) => state.updateBlocks);
	const { isSignedIn } = useAuth();
	const cloudUploadEnabled = useVideoPlayerStore(
		(state) => state.cloudUploadEnabled,
	);
	const videoDuration = useVideoPlayerStore((state) => state.videoDuration);
	const mediaDurationMs = isValidDuration(videoDuration)
		? Math.round(videoDuration * 1000)
		: 0;

	const sessionMode = getSessionMode({
		isSignedIn: !!isSignedIn,
		projectId,
		cloudUploadEnabled,
	});
	const isLocalMode = isLocalTimelineMode(sessionMode);

	const localBlocks = useLocalTimelineStore((state) => state.localBlocks);
	const localTracks = useLocalTimelineStore((state) => state.localTracks);
	const replaceLocalBlocks = useLocalTimelineStore(
		(state) => state.replaceLocalBlocks,
	);
	const addLocalBlock = useLocalTimelineStore((state) => state.addLocalBlock);

	useEffect(() => {
		setCurrentProjectId(projectId);
	}, [projectId, setCurrentProjectId]);

	const convexBlocks = useQuery(
		api.timeline_blocks.list,
		projectId && !isLocalMode ? { projectId } : "skip",
	);

	const tracks = useQuery(
		api.timeline_tracks.list,
		projectId && !isLocalMode ? { projectId } : "skip",
	);

	const createBlock = useMutation(api.timeline_blocks.create);
	const updateMetadata = useMutation(api.timeline_blocks.updateMetadata);
	const duplicateBlock = useMutation(api.timeline_blocks.duplicate);
	const splitBlock = useMutation(api.timeline_blocks.split);
	const initializeTracks = useMutation(
		api.timeline_tracks.initializeDefaultTracks,
	);
	const batchUpdate = useMutation(
		api.timeline_blocks.batchUpdate,
	).withOptimisticUpdate((localStore, args) => {
		if (!projectId) return;
		const current = localStore.getQuery(api.timeline_blocks.list, {
			projectId,
		});
		if (!current) return;
		const updates = new Map(args.updates.map((u) => [u.blockId, u]));
		localStore.setQuery(
			api.timeline_blocks.list,
			{ projectId },
			current.map((block) => {
				const update = updates.get(block._id);
				if (!update) return block;
				return {
					...block,
					startMs: update.startMs ?? block.startMs,
					durationMs: update.durationMs ?? block.durationMs,
					trimStartMs: update.trimStartMs ?? block.trimStartMs,
					trimEndMs: update.trimEndMs ?? block.trimEndMs,
				};
			}),
		);
	});
	const removeBlock = useMutation(
		api.timeline_blocks.remove,
	).withOptimisticUpdate((localStore, args) => {
		if (!projectId) return;
		const current = localStore.getQuery(api.timeline_blocks.list, {
			projectId,
		});
		if (!current) return;
		const next = args.ripple
			? removeBlockAndRipple(current, args.blockId)
			: current.filter((block) => block._id !== args.blockId);
		localStore.setQuery(api.timeline_blocks.list, { projectId }, next);
	});

	const sourceBlocks: ConvexTimelineBlock[] = isLocalMode
		? localBlocks
		: (convexBlocks ?? EMPTY_BLOCKS);

	const trackMap = useMemo(() => {
		const map = new Map<string, number>();
		if (isLocalMode) {
			for (const track of localTracks) map.set(track.id, track.order);
		} else {
			for (const track of tracks ?? []) map.set(track._id, track.order);
		}
		return map;
	}, [isLocalMode, localTracks, tracks]);

	const blocks = useMemo(() => {
		if (!isLocalMode && !tracks) return [];
		return sourceBlocks.map((block) =>
			convexBlockToTimelineBlock(block, trackMap.get(block.trackId) ?? 0),
		);
	}, [isLocalMode, sourceBlocks, tracks, trackMap]);

	const overlayTrackId = useMemo(() => {
		if (isLocalMode) {
			return localTracks.find((t) => t.kind === "overlay")?.id;
		}
		return tracks?.find((t) => t.kind === "overlay")?._id;
	}, [isLocalMode, localTracks, tracks]);

	useEffect(() => {
		if (projectId && !isLocalMode && tracks && tracks.length === 0) {
			initializeTracks({ projectId });
		}
	}, [projectId, isLocalMode, tracks, initializeTracks]);

	useEffect(() => {
		if (isLocalMode || convexBlocks) updateBlocks(sourceBlocks);
	}, [isLocalMode, convexBlocks, sourceBlocks, updateBlocks]);

	/** Show an in-progress edit in the preview without persisting it. */
	const previewBlock = useCallback(
		(blockId: string, patch: BlockTimingPatch) => {
			const target = sourceBlocks.find((block) => block._id === blockId);
			if (!target) return;
			if (target.blockType === "video") {
				updateBlocks(
					applyVideoTiming(sourceBlocks, blockId, patch, mediaDurationMs),
				);
				return;
			}
			// Overlay edits do not ripple the video track.
			updateBlocks([
				...sourceBlocks.filter((block) => block._id !== blockId),
				{ ...target, ...patch },
			]);
		},
		[sourceBlocks, mediaDurationMs, updateBlocks],
	);

	const cancelPreview = useCallback(() => {
		updateBlocks(sourceBlocks);
	}, [sourceBlocks, updateBlocks]);

	const previewTimeline = useCallback(
		(next: ConvexTimelineBlock[]) => {
			updateBlocks(next);
		},
		[updateBlocks],
	);

	const commitBlocks = useCallback(
		async (next: ConvexTimelineBlock[]) => {
			updateBlocks(next);
			if (isLocalMode) {
				replaceLocalBlocks(next);
				return true;
			}
			const updates = diffBlockTimings(sourceBlocks, next);
			if (updates.length === 0) return true;
			try {
				await batchUpdate({ updates });
				return true;
			} catch (error) {
				console.error("Timeline update failed:", error);
				toast.error("Couldn't save that timeline change");
				updateBlocks(sourceBlocks);
				return false;
			}
		},
		[isLocalMode, sourceBlocks, updateBlocks, replaceLocalBlocks, batchUpdate],
	);

	const trimVideoClip = useCallback(
		async (blockId: string, trim: BlockTimingPatch) => {
			const next = applyVideoTiming(
				sourceBlocks,
				blockId,
				trim,
				mediaDurationMs,
			);
			const saved = await commitBlocks(next);
			if (!saved) return null;
			return next.find((block) => block._id === blockId) ?? null;
		},
		[sourceBlocks, mediaDurationMs, commitBlocks],
	);

	const moveVideoClip = useCallback(
		async (blockId: string, desiredStartMs: number, ripple = false) => {
			const next = relocateVideoClip(
				sourceBlocks,
				blockId,
				desiredStartMs,
				ripple,
			);
			const saved = await commitBlocks(next);
			if (!saved) return null;
			return next.find((block) => block._id === blockId) ?? null;
		},
		[sourceBlocks, commitBlocks],
	);

	const setOverlayTiming = useCallback(
		async (blockId: string, startMs: number, durationMs: number) => {
			await commitBlocks(
				sourceBlocks.map((block) =>
					block._id === blockId
						? {
								...block,
								startMs: Math.round(startMs),
								durationMs: Math.round(durationMs),
							}
						: block,
				),
			);
		},
		[sourceBlocks, commitBlocks],
	);

	const deleteBlock = useCallback(
		async (blockId: string, ripple = false) => {
			const block = sourceBlocks.find((b) => b._id === blockId);
			if (!block) return;

			if (selectedBlock === blockId) setSelectedBlock(null);

			const isLastVideoClip =
				block.blockType === "video" && getVideoClips(sourceBlocks).length === 1;

			const next = ripple
				? removeBlockAndRipple(sourceBlocks, blockId)
				: sourceBlocks.filter((candidate) => candidate._id !== blockId);
			updateBlocks(next);
			if (isLocalMode) {
				replaceLocalBlocks(next);
				if (isLastVideoClip) onLastVideoClipDelete?.();
				return;
			}
			await removeBlock({ blockId: toBlockId(blockId), ripple });
			if (isLastVideoClip) onLastVideoClipDelete?.();
		},
		[
			sourceBlocks,
			selectedBlock,
			setSelectedBlock,
			onLastVideoClipDelete,
			updateBlocks,
			isLocalMode,
			replaceLocalBlocks,
			removeBlock,
		],
	);

	/** Free spot for `durationMs` on the block type's lane nearest to `desiredStartMs`. */
	const findOverlaySlot = useCallback(
		(
			blockType: ConvexTimelineBlock["blockType"],
			desiredStartMs: number,
			durationMs: number,
		) => {
			const laneEndMs = Math.max(getContentEndMs(sourceBlocks), durationMs);
			const lane = sourceBlocks
				.filter((b) => b.blockType === blockType)
				.map((b) => ({
					id: b._id,
					start: b.startMs / 1000,
					duration: b.durationMs / 1000,
				}));
			const gaps = computeValidGaps(
				lane,
				laneEndMs / 1000,
				durationMs / 1000,
				0,
			);
			const start = constrainToValidGaps(
				desiredStartMs / 1000,
				durationMs / 1000,
				gaps,
			);
			return start === null ? null : Math.round(start * 1000);
		},
		[sourceBlocks],
	);

	const duplicateOverlay = useCallback(
		async (blockId: string) => {
			const block = sourceBlocks.find((b) => b._id === blockId);
			if (!block || block.blockType === "video") return;

			const newStartMs = findOverlaySlot(
				block.blockType,
				block.startMs + block.durationMs,
				block.durationMs,
			);
			if (newStartMs === null) {
				toast.error("No room on that lane to duplicate");
				return;
			}

			if (isLocalMode) {
				const { _id, _creationTime, projectId: _p, ...rest } = block;
				addLocalBlock({ ...rest, startMs: newStartMs, createdAt: Date.now() });
				return;
			}
			await duplicateBlock({ blockId: toBlockId(blockId), newStartMs });
		},
		[sourceBlocks, findOverlaySlot, isLocalMode, addLocalBlock, duplicateBlock],
	);

	const addOverlay = useCallback(
		async (blockData: BlockData) => {
			if (!overlayTrackId) return;

			const playheadMs = usePlayheadStore.getState().playheadMs;
			const durationMs = Math.min(
				NEW_OVERLAY_DURATION_MS,
				Math.max(
					MIN_OVERLAY_DURATION_MS,
					MIN_CLIP_DURATION_MS,
					getContentEndMs(sourceBlocks),
				),
			);
			const startMs = findOverlaySlot(blockData.type, playheadMs, durationMs);
			if (startMs === null) {
				toast.error(
					`No room for another ${blockData.label.toLowerCase()} block`,
				);
				return;
			}

			const metadata: TimelineBlockMetadata = {
				label: blockData.label,
				color: blockData.color,
				zoomLevel: blockData.zoomLevel,
				cropX: blockData.cropX,
				cropY: blockData.cropY,
				cropW: blockData.cropW,
				cropH: blockData.cropH,
			};

			if (isLocalMode) {
				const id = addLocalBlock({
					trackId: overlayTrackId as Id<"timeline_tracks">,
					blockType: blockData.type,
					startMs,
					durationMs,
					trimStartMs: 0,
					trimEndMs: 0,
					zIndex: 1,
					transforms: { scale: 1, x: 0, y: 0, opacity: 1, rotation: 0 },
					metadata,
					createdAt: Date.now(),
				});
				setSelectedBlock(id);
				return;
			}
			if (!projectId) return;
			const id = await createBlock({
				projectId,
				trackId: overlayTrackId as Id<"timeline_tracks">,
				blockType: blockData.type,
				startMs,
				durationMs,
				metadata,
			});
			setSelectedBlock(id);
		},
		[
			overlayTrackId,
			sourceBlocks,
			findOverlaySlot,
			isLocalMode,
			addLocalBlock,
			setSelectedBlock,
			projectId,
			createBlock,
		],
	);

	const splitAt = useCallback(
		async (timeMs: number) => {
			const contains = (b: ConvexTimelineBlock) =>
				timeMs > b.startMs && timeMs < b.startMs + b.durationMs;
			const selected = sourceBlocks.find((b) => b._id === selectedBlock);
			const target =
				selected && contains(selected)
					? selected
					: getVideoClips(sourceBlocks).find(contains);
			if (!target) return;

			const splitTimeMs = Math.round(timeMs);
			const minimum =
				target.blockType === "video"
					? MIN_CLIP_DURATION_MS
					: MIN_OVERLAY_DURATION_MS;
			if (
				!Number.isFinite(splitTimeMs) ||
				splitTimeMs - target.startMs < minimum ||
				target.startMs + target.durationMs - splitTimeMs < minimum
			)
				return;
			if (!isLocalMode) {
				await splitBlock({ blockId: target._id, splitTimeMs });
				return;
			}

			const firstDurationMs = splitTimeMs - target.startMs;
			const { _id, _creationTime, projectId: _p, ...rest } = target;
			replaceLocalBlocks(
				sourceBlocks.map((b) =>
					b._id === target._id
						? {
								...b,
								durationMs: firstDurationMs,
								trimEndMs:
									b.blockType === "video"
										? b.trimEndMs + b.durationMs - firstDurationMs
										: b.trimEndMs,
							}
						: b,
				),
			);
			addLocalBlock({
				...rest,
				startMs: splitTimeMs,
				durationMs: target.durationMs - firstDurationMs,
				trimStartMs:
					target.blockType === "video"
						? target.trimStartMs + firstDurationMs
						: target.trimStartMs,
				metadata: { ...target.metadata },
				createdAt: Date.now(),
			});
		},
		[
			sourceBlocks,
			selectedBlock,
			isLocalMode,
			splitBlock,
			replaceLocalBlocks,
			addLocalBlock,
		],
	);

	const updateBlockMetadata = useCallback(
		async (
			blockId: string,
			metadata: Partial<TimelineBlockMetadata>,
			persist = true,
		) => {
			const block = sourceBlocks.find((b) => b._id === blockId);
			if (!block) return;

			const mergedMetadata = { ...(block.metadata ?? {}), ...metadata };
			const next = sourceBlocks.map((b) =>
				b._id === blockId ? { ...b, metadata: mergedMetadata } : b,
			);
			updateBlocks(next);

			if (!persist) return;
			if (isLocalMode) {
				replaceLocalBlocks(next);
				return;
			}
			await updateMetadata({
				blockId: toBlockId(blockId),
				metadata: mergedMetadata,
			});
		},
		[
			sourceBlocks,
			updateBlocks,
			isLocalMode,
			replaceLocalBlocks,
			updateMetadata,
		],
	);

	// UI event handlers must report rejected writes and restore the committed preview.
	const guarded =
		<Args extends unknown[], Result>(
			action: (...args: Args) => Promise<Result>,
		) =>
		async (...args: Args): Promise<Result | undefined> => {
			try {
				return await action(...args);
			} catch (error) {
				console.error("Timeline edit failed:", error);
				updateBlocks(sourceBlocks);
				toast.error("Couldn't save that edit. Please try again.");
			}
		};

	return {
		blocks,
		sourceBlocks,
		mediaDurationMs,
		previewBlock,
		previewTimeline,
		cancelPreview,
		commitTimeline: commitBlocks,
		trimVideoClip,
		moveVideoClip,
		setOverlayTiming,
		deleteBlock: guarded(deleteBlock),
		duplicateOverlay: guarded(duplicateOverlay),
		addOverlay: guarded(addOverlay),
		splitAt: guarded(splitAt),
		updateBlockMetadata: guarded(updateBlockMetadata),
	};
};

export type TimelineBlocksApi = ReturnType<typeof useTimelineBlocks>;
