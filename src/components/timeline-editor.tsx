import TimelineOverlayBlock, {
	OVERLAY_STYLES,
} from "@/components/timeline/timeline-overlay-block";
import TimelinePlayhead from "@/components/timeline/timeline-playhead";
import TimelineRuler from "@/components/timeline/timeline-ruler";
import TimelineVideoClip from "@/components/timeline/timeline-video-clip";
import {
	END_GUTTER_PX,
	FRAME_STEP_MS,
	LANE_GAP,
	LANE_HEADER_WIDTH,
	MAX_PIXELS_PER_SECOND,
	msToPx,
	OVERLAY_LANE_HEIGHT,
	pxToMs,
	RULER_HEIGHT,
	VIDEO_LANE_HEIGHT,
} from "@/components/timeline/timeline-layout";
import PlaybackControls from "@/components/ui/playback-controls";
import { Slider } from "@/components/ui/slider";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
	OverlayBlockType,
	TimelineBlocksApi,
} from "@/lib/hooks/use-timeline-blocks";
import { usePlayheadStore } from "@/lib/playhead-store";
import { startPointerDrag } from "@/lib/pointer-drag";
import {
	type TrimEdge,
	getContentEndMs,
	getVideoClips,
	relocateVideoClip,
	snapMoveStartMs,
	snapTimeMs,
	timelineToSourceMs,
	trimVideoEdge,
} from "@/lib/timeline-ripple";
import type { BlockData, ConvexTimelineBlock } from "@/lib/types/timeline";
import { cn } from "@/lib/utils";
import { useVideoPlayerStore } from "@/lib/video-player-store";
import { Crop, Film, Maximize2, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import type React from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

interface TimelineEditorProps {
	timeline: TimelineBlocksApi;
	selectedBlock: string | null;
	setSelectedBlock: (id: string | null) => void;
	onSeek: (timeMs: number) => void;
}

const OVERLAY_PRESETS: Record<OverlayBlockType, BlockData> = {
	zoom: { type: "zoom", label: "Zoom", color: "bg-violet-500", zoomLevel: 1.5 },
	pan: {
		type: "pan",
		label: "Crop",
		color: "bg-sky-500",
		cropX: 10,
		cropY: 10,
		cropW: 80,
		cropH: 80,
	},
};

const OVERLAY_LANES: ReadonlyArray<{
	type: OverlayBlockType;
	icon: typeof ZoomIn;
}> = [
	{ type: "zoom", icon: ZoomIn },
	{ type: "pan", icon: Crop },
];

const ZOOM_STEP = 1.5;

const clamp = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

const isEditableTarget = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	(target.isContentEditable ||
		["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

interface ToolbarButtonProps {
	label: string;
	shortcut?: string;
	disabled?: boolean;
	onClick: () => void;
	children: React.ReactNode;
}

const ToolbarButton = ({
	label,
	shortcut,
	disabled,
	onClick,
	children,
}: ToolbarButtonProps) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<button
				type="button"
				aria-label={label}
				disabled={disabled}
				onClick={onClick}
				className="flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
			>
				{children}
			</button>
		</TooltipTrigger>
		<TooltipContent>
			<span>{label}</span>
			{shortcut && <span className="ml-2 opacity-60">{shortcut}</span>}
		</TooltipContent>
	</Tooltip>
);

export default function TimelineEditor({
	timeline,
	selectedBlock,
	setSelectedBlock,
	onSeek,
}: TimelineEditorProps) {
	const isPlaying = usePlayheadStore((s) => s.isPlaying);
	const setIsPlaying = usePlayheadStore((s) => s.setIsPlaying);
	const videoSrc = useVideoPlayerStore((s) => s.videoSrc);
	const loop = useVideoPlayerStore((s) => s.loop);
	const muted = useVideoPlayerStore((s) => s.muted);
	const setLoop = useVideoPlayerStore((s) => s.setLoop);
	const setMuted = useVideoPlayerStore((s) => s.setMuted);

	const { sourceBlocks, mediaDurationMs } = timeline;
	const [draftBlocks, setDraftBlocks] = useState<ConvexTimelineBlock[] | null>(
		null,
	);
	const [ripple, setRipple] = useState(false);
	// zoom stays on the committed edit so a trim doesn't rescale under the cursor
	const layoutBlocks = draftBlocks ?? sourceBlocks;
	const videoClips = useMemo(() => getVideoClips(layoutBlocks), [layoutBlocks]);
	const contentEndMs = getContentEndMs(layoutBlocks);
	const overlayEndMs = sourceBlocks.reduce(
		(end, b) =>
			b.blockType === "video" ? end : Math.max(end, b.startMs + b.durationMs),
		0,
	);
	const fitEndMs = Math.max(getContentEndMs(sourceBlocks), overlayEndMs, 1000);
	const extentMs = Math.max(fitEndMs, contentEndMs);

	const scrollRef = useRef<HTMLDivElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const [viewportWidth, setViewportWidth] = useState(0);
	const [zoom, setZoom] = useState(1);

	useLayoutEffect(() => {
		const el = scrollRef.current;
		if (!el) return;
		const update = () => setViewportWidth(el.clientWidth);
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	const fitPixelsPerSecond =
		viewportWidth > END_GUTTER_PX
			? (viewportWidth - END_GUTTER_PX) / (fitEndMs / 1000)
			: 40;
	const maxZoom = Math.max(1, MAX_PIXELS_PER_SECOND / fitPixelsPerSecond);
	const effectiveZoom = clamp(zoom, 1, maxZoom);
	const pixelsPerSecond = fitPixelsPerSecond * effectiveZoom;
	const contentWidthPx = Math.max(
		viewportWidth,
		msToPx(extentMs, pixelsPerSecond) + END_GUTTER_PX,
	);

	// keep the time under the anchor (cursor or playhead) fixed while zooming
	const pendingAnchorRef = useRef<{
		anchorMs: number;
		anchorPx: number;
	} | null>(null);
	const applyZoom = (nextZoom: number, anchorClientX?: number) => {
		const scroller = scrollRef.current;
		const clamped = clamp(nextZoom, 1, maxZoom);
		if (scroller) {
			const rect = scroller.getBoundingClientRect();
			const playheadPx =
				msToPx(usePlayheadStore.getState().playheadMs, pixelsPerSecond) -
				scroller.scrollLeft;
			const anchorPx =
				anchorClientX !== undefined
					? anchorClientX - rect.left
					: clamp(playheadPx, 0, scroller.clientWidth);
			pendingAnchorRef.current = {
				anchorPx,
				anchorMs: pxToMs(scroller.scrollLeft + anchorPx, pixelsPerSecond),
			};
		}
		setZoom(clamped);
	};

	useLayoutEffect(() => {
		const pending = pendingAnchorRef.current;
		const scroller = scrollRef.current;
		if (!pending || !scroller) return;
		pendingAnchorRef.current = null;
		scroller.scrollLeft =
			msToPx(pending.anchorMs, pixelsPerSecond) - pending.anchorPx;
	}, [pixelsPerSecond]);

	const applyZoomRef = useRef(applyZoom);
	const zoomRef = useRef(effectiveZoom);
	useLayoutEffect(() => {
		applyZoomRef.current = applyZoom;
		zoomRef.current = effectiveZoom;
	});

	useEffect(() => {
		const scroller = scrollRef.current;
		if (!scroller) return;
		const handleWheel = (e: WheelEvent) => {
			if (e.ctrlKey || e.metaKey) {
				e.preventDefault();
				applyZoomRef.current(
					zoomRef.current *
						Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.01),
					e.clientX,
				);
				return;
			}
			const canScroll = scroller.scrollWidth > scroller.clientWidth;
			if (canScroll && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
				e.preventDefault();
				scroller.scrollLeft += e.deltaY;
			}
		};
		scroller.addEventListener("wheel", handleWheel, { passive: false });
		return () => scroller.removeEventListener("wheel", handleWheel);
	}, []);

	const timeFromClientX = (clientX: number) => {
		const rect = contentRef.current?.getBoundingClientRect();
		if (!rect) return 0;
		return clamp(
			pxToMs(clientX - rect.left, pixelsPerSecond),
			0,
			Math.max(0, contentEndMs - 1),
		);
	};

	const handleScrubPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const wasPlaying = usePlayheadStore.getState().isPlaying;
		if (wasPlaying) setIsPlaying(false);
		onSeek(timeFromClientX(e.clientX));
		const resume = () => {
			if (wasPlaying) setIsPlaying(true);
		};
		startPointerDrag(e, {
			onMove: (_dx, event) => onSeek(timeFromClientX(event.clientX)),
			onEnd: resume,
			onCancel: resume,
		});
	};

	const handleLanePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		setSelectedBlock(null);
		handleScrubPointerDown(e);
	};

	const pausePlayback = () => {
		if (usePlayheadStore.getState().isPlaying) setIsPlaying(false);
	};

	const snapThresholdMs = () =>
		pixelsPerSecond > 0 ? pxToMs(8, pixelsPerSecond) : 0;

	const edgeTargets = (blockId: string) => {
		const targets = [0];
		for (const clip of getVideoClips(sourceBlocks)) {
			if (clip._id === blockId) continue;
			targets.push(clip.startMs, clip.startMs + clip.durationMs);
		}
		return targets;
	};

	const showDraft = (next: ConvexTimelineBlock[]) => {
		setDraftBlocks(next);
		timeline.previewTimeline(next);
	};

	const clearDraft = () => {
		setDraftBlocks(null);
		timeline.cancelPreview();
	};

	const draftTrim = (blockId: string, edge: TrimEdge, deltaMs: number) => {
		const clip = sourceBlocks.find((block) => block._id === blockId);
		if (!clip) return sourceBlocks;
		const edgeMs =
			edge === "start"
				? clip.startMs + deltaMs
				: clip.startMs + clip.durationMs + deltaMs;
		const snapped = snapTimeMs(edgeMs, edgeTargets(blockId), snapThresholdMs());
		return trimVideoEdge(
			sourceBlocks,
			blockId,
			edge,
			deltaMs + (snapped - edgeMs),
			mediaDurationMs,
			ripple,
		);
	};

	const draftMove = (blockId: string, desiredStartMs: number) => {
		const clip = sourceBlocks.find((block) => block._id === blockId);
		if (!clip) return sourceBlocks;
		const startMs = ripple
			? desiredStartMs
			: snapMoveStartMs(
					desiredStartMs,
					clip.durationMs,
					[...edgeTargets(blockId), usePlayheadStore.getState().playheadMs],
					snapThresholdMs(),
				);
		return relocateVideoClip(sourceBlocks, blockId, startMs, ripple);
	};

	const seekTrimEdge = (
		next: ConvexTimelineBlock[],
		blockId: string,
		edge: TrimEdge,
	) => {
		const clip = next.find((block) => block._id === blockId);
		if (!clip) return;
		onSeek(
			edge === "start"
				? clip.startMs
				: Math.max(clip.startMs, clip.startMs + clip.durationMs - 1),
		);
	};

	const handleTrimPreview = (
		blockId: string,
		edge: TrimEdge,
		deltaMs: number,
	) => {
		const next = draftTrim(blockId, edge, deltaMs);
		showDraft(next);
		seekTrimEdge(next, blockId, edge);
	};

	const handleTrimCancel = () => {
		clearDraft();
	};

	const handleTrimCommit = async (
		blockId: string,
		edge: TrimEdge,
		deltaMs: number,
	) => {
		const next = draftTrim(blockId, edge, deltaMs);
		const saved = await timeline.commitTimeline(next);
		setDraftBlocks(null);
		if (!saved) return;
		seekTrimEdge(next, blockId, edge);
	};

	const handleMovePreview = (blockId: string, desiredStartMs: number) => {
		showDraft(draftMove(blockId, desiredStartMs));
	};

	const handleMoveCommit = async (blockId: string, desiredStartMs: number) => {
		const next = draftMove(blockId, desiredStartMs);
		const saved = await timeline.commitTimeline(next);
		setDraftBlocks(null);
		if (!saved) return;
	};

	const handleMoveCancel = () => {
		clearDraft();
	};

	const handlePlayPause = () => {
		if (!isPlaying) {
			const { playheadMs } = usePlayheadStore.getState();
			if (playheadMs >= contentEndMs - 1) onSeek(0);
		}
		setIsPlaying(!isPlaying);
	};

	const handleSplit = () => {
		pausePlayback();
		timeline.splitAt(usePlayheadStore.getState().playheadMs);
	};

	const handleDeleteSelected = () => {
		pausePlayback();
		if (selectedBlock) timeline.deleteBlock(selectedBlock, ripple);
	};

	const handleStep = (deltaMs: number) => {
		pausePlayback();
		onSeek(
			clamp(
				usePlayheadStore.getState().playheadMs + deltaMs,
				0,
				contentEndMs - 1,
			),
		);
	};

	const shortcutsRef = useRef<Record<string, (e: KeyboardEvent) => void>>({});
	useLayoutEffect(() => {
		shortcutsRef.current = {
			" ": handlePlayPause,
			k: handlePlayPause,
			s: handleSplit,
			r: () => setRipple((value) => !value),
			Delete: handleDeleteSelected,
			Backspace: handleDeleteSelected,
			ArrowLeft: (e) => handleStep(e.shiftKey ? -1000 : -FRAME_STEP_MS),
			ArrowRight: (e) => handleStep(e.shiftKey ? 1000 : FRAME_STEP_MS),
			Home: () => onSeek(0),
			End: () => onSeek(Math.max(0, contentEndMs - 1)),
			Escape: () => setSelectedBlock(null),
		};
	});

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.defaultPrevented || isEditableTarget(e.target)) return;
			if (
				e.target instanceof Element &&
				e.target.closest(
					'button, [role="slider"], [role="menu"], [role="dialog"]',
				)
			)
				return;
			if (e.repeat && ["s", "r", "Delete", "Backspace"].includes(e.key)) return;
			if (e.metaKey || e.ctrlKey || e.altKey) return;
			const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
			const shortcut = shortcutsRef.current[key];
			if (!shortcut) return;
			e.preventDefault();
			shortcut(e);
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, []);

	if (videoClips.length === 0) {
		return (
			<div className="py-12 text-center">
				<p className="text-sm text-muted-foreground">
					Record or upload a video to start editing
				</p>
			</div>
		);
	}

	const selected = sourceBlocks.find((b) => b._id === selectedBlock);

	const renderOverlayLane = (type: OverlayBlockType) => {
		const laneBlocks = sourceBlocks.filter((b) => b.blockType === type);
		const laneEndMs = laneBlocks.reduce(
			(end, b) => Math.max(end, b.startMs + b.durationMs),
			contentEndMs,
		);
		return (
			<div
				key={type}
				onPointerDown={handleLanePointerDown}
				className="relative rounded-md bg-muted/40"
				style={{ height: OVERLAY_LANE_HEIGHT }}
			>
				{laneBlocks.length === 0 && (
					<button
						type="button"
						onPointerDown={(e) => e.stopPropagation()}
						onClick={() => timeline.addOverlay(OVERLAY_PRESETS[type])}
						className="absolute inset-y-0 left-2 my-auto h-fit rounded px-1.5 py-0.5 text-[11px] text-muted-foreground/70 hover:bg-accent hover:text-foreground"
					>
						+ Add {OVERLAY_STYLES[type].label.toLowerCase()} at playhead
					</button>
				)}
				{laneBlocks.map((block) => (
					<TimelineOverlayBlock
						key={block._id}
						block={block}
						laneBlocks={laneBlocks}
						laneEndMs={laneEndMs}
						frameTimeSec={
							(timelineToSourceMs(sourceBlocks, block.startMs) ?? 0) / 1000
						}
						pixelsPerSecond={pixelsPerSecond}
						isSelected={selectedBlock === block._id}
						onSelect={setSelectedBlock}
						onInteractionStart={pausePlayback}
						onSeek={onSeek}
						onTimingPreview={(id, startMs, durationMs) =>
							timeline.previewBlock(id, { startMs, durationMs })
						}
						onTimingCommit={timeline.setOverlayTiming}
						onTimingCancel={timeline.cancelPreview}
						onUpdateMetadata={timeline.updateBlockMetadata}
						onDuplicate={timeline.duplicateOverlay}
						onDelete={timeline.deleteBlock}
					/>
				))}
			</div>
		);
	};

	const renderVideoClip = (clip: ConvexTimelineBlock) => (
		<TimelineVideoClip
			key={clip._id}
			clip={clip}
			videoSrc={videoSrc}
			pixelsPerSecond={pixelsPerSecond}
			isSelected={selectedBlock === clip._id}
			onSelect={setSelectedBlock}
			onSeek={onSeek}
			onInteractionStart={pausePlayback}
			onTrimPreview={handleTrimPreview}
			onTrimCommit={handleTrimCommit}
			onTrimCancel={handleTrimCancel}
			onMovePreview={handleMovePreview}
			onMoveCommit={handleMoveCommit}
			onMoveCancel={handleMoveCancel}
			onSplit={(timeMs) => {
				pausePlayback();
				timeline.splitAt(timeMs);
			}}
			onDelete={(blockId) => timeline.deleteBlock(blockId, ripple)}
		/>
	);

	return (
		<TooltipProvider>
			<div className="flex flex-col bg-card select-none">
				<div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border/60 px-3 py-2">
					<PlaybackControls
						hasVideo
						videoDuration={contentEndMs / 1000}
						isPlaying={isPlaying}
						loop={loop}
						muted={muted}
						onPlayPause={handlePlayPause}
						onSplit={handleSplit}
						onSkipToStart={() => onSeek(0)}
						onToggleLoop={() => setLoop(!loop)}
						onToggleMute={() => setMuted(!muted)}
					/>
					<div className="h-5 w-px bg-border" />
					<div className="flex items-center gap-1">
						<ToolbarButton
							label="Add zoom at playhead"
							onClick={() => timeline.addOverlay(OVERLAY_PRESETS.zoom)}
						>
							<ZoomIn size={14} />
							Zoom
						</ToolbarButton>
						<ToolbarButton
							label="Add crop at playhead"
							onClick={() => timeline.addOverlay(OVERLAY_PRESETS.pan)}
						>
							<Crop size={14} />
							Crop
						</ToolbarButton>
						<ToolbarButton
							label="Delete selected"
							shortcut="⌫"
							disabled={!selected}
							onClick={handleDeleteSelected}
						>
							<Trash2 size={14} />
						</ToolbarButton>
						<Tooltip>
							<TooltipTrigger asChild>
								<button
									type="button"
									aria-pressed={ripple}
									aria-label="Ripple edits"
									onClick={() => setRipple((value) => !value)}
									className={cn(
										"flex h-7 items-center rounded-md px-2 text-xs font-medium transition-colors",
										ripple
											? "bg-primary/15 text-foreground"
											: "text-muted-foreground hover:bg-accent hover:text-foreground",
									)}
								>
									Ripple
								</button>
							</TooltipTrigger>
							<TooltipContent>
								<span>Pull later clips along with an edit</span>
								<span className="ml-2 opacity-60">R</span>
							</TooltipContent>
						</Tooltip>
					</div>
					<div className="ml-auto flex items-center gap-1">
						<ToolbarButton
							label="Zoom out"
							disabled={effectiveZoom <= 1}
							onClick={() => applyZoom(effectiveZoom / ZOOM_STEP)}
						>
							<ZoomOut size={14} />
						</ToolbarButton>
						<Slider
							aria-label="Timeline zoom"
							className="w-24"
							min={0}
							max={100}
							step={1}
							value={[
								maxZoom > 1
									? (Math.log(effectiveZoom) / Math.log(maxZoom)) * 100
									: 0,
							]}
							onValueChange={([value]) =>
								applyZoom(maxZoom ** ((value ?? 0) / 100))
							}
						/>
						<ToolbarButton
							label="Zoom in"
							shortcut="⌘ scroll"
							disabled={effectiveZoom >= maxZoom}
							onClick={() => applyZoom(effectiveZoom * ZOOM_STEP)}
						>
							<ZoomIn size={14} />
						</ToolbarButton>
						<ToolbarButton
							label="Fit timeline"
							disabled={effectiveZoom <= 1}
							onClick={() => applyZoom(1)}
						>
							<Maximize2 size={14} />
						</ToolbarButton>
					</div>
				</div>

				<div className="flex">
					<div
						className="shrink-0 border-r border-border/60 text-[11px] font-medium text-muted-foreground"
						style={{ width: LANE_HEADER_WIDTH }}
					>
						<div style={{ height: RULER_HEIGHT }} />
						<div
							className="flex flex-col px-2"
							style={{ gap: LANE_GAP, paddingBlock: LANE_GAP }}
						>
							<div
								className="flex items-center gap-1.5"
								style={{ height: VIDEO_LANE_HEIGHT }}
							>
								<Film size={13} />
								Video
							</div>
							{OVERLAY_LANES.map(({ type, icon: Icon }) => (
								<div
									key={type}
									className="flex items-center gap-1.5"
									style={{ height: OVERLAY_LANE_HEIGHT }}
								>
									<Icon size={13} />
									{OVERLAY_STYLES[type].label}
								</div>
							))}
						</div>
					</div>

					<div
						ref={scrollRef}
						className="relative min-w-0 flex-1 overflow-x-auto overflow-y-hidden"
					>
						<div
							ref={contentRef}
							className="relative"
							style={{ width: contentWidthPx }}
						>
							<TimelineRuler
								pixelsPerSecond={pixelsPerSecond}
								widthPx={contentWidthPx}
								onPointerDown={handleScrubPointerDown}
							/>
							<div
								className="relative flex flex-col"
								style={{ gap: LANE_GAP, paddingBlock: LANE_GAP }}
							>
								<div
									onPointerDown={handleLanePointerDown}
									className="relative"
									style={{ height: VIDEO_LANE_HEIGHT }}
								>
									{videoClips.map(renderVideoClip)}
								</div>
								{OVERLAY_LANES.map(({ type }) => renderOverlayLane(type))}
							</div>
							<div
								className="pointer-events-none absolute right-0 bottom-0 border-l border-dashed border-border"
								style={{
									top: RULER_HEIGHT,
									left: msToPx(contentEndMs, pixelsPerSecond),
									background:
										"repeating-linear-gradient(135deg, color-mix(in oklch, var(--muted-foreground) 10%, transparent) 0 6px, transparent 6px 12px)",
								}}
							/>
							<TimelinePlayhead
								pixelsPerSecond={pixelsPerSecond}
								scrollRef={scrollRef}
								onPointerDown={handleScrubPointerDown}
							/>
						</div>
					</div>
				</div>

				<p className="border-t border-border/40 px-3 py-1.5 text-[10px] text-muted-foreground/70">
					Space play · S split · R ripple · ←/→ step frame (⇧ 1s) · ⌫ delete ·
					drag edges to trim · drag a clip to move it · ⌘/Ctrl + scroll to zoom
				</p>
			</div>
		</TooltipProvider>
	);
}
