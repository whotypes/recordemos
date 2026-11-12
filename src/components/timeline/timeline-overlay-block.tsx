import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuShortcut,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { startPointerDrag } from "@/lib/pointer-drag";
import { MIN_OVERLAY_DURATION_MS } from "@/lib/timeline-ripple";
import {
	computeResizeBounds,
	computeValidGaps,
	constrainToValidGaps,
} from "@/lib/timeline-gap-solver";
import type {
	ConvexTimelineBlock,
	TimelineBlockMetadata,
} from "@/lib/types/timeline";
import { cn } from "@/lib/utils";
import { Copy, Trash2 } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { msToPx, OVERLAY_LANE_HEIGHT, pxToMs } from "./timeline-layout";
import TimelineTrimHandle from "./timeline-trim-handle";
import ZoomMinimap from "./zoom-minimap";

interface TimelineOverlayBlockProps {
	block: ConvexTimelineBlock;
	laneBlocks: ConvexTimelineBlock[];
	laneEndMs: number;
	frameTimeSec: number;
	pixelsPerSecond: number;
	isSelected: boolean;
	onSelect: (blockId: string) => void;
	onInteractionStart: () => void;
	onSeek: (timeMs: number) => void;
	onTimingPreview: (
		blockId: string,
		startMs: number,
		durationMs: number,
	) => void;
	onTimingCommit: (
		blockId: string,
		startMs: number,
		durationMs: number,
	) => void;
	onTimingCancel: () => void;
	onUpdateMetadata: (
		blockId: string,
		metadata: Partial<TimelineBlockMetadata>,
		persist: boolean,
	) => void;
	onDuplicate: (blockId: string) => void;
	onDelete: (blockId: string) => void;
}

type Timing = { startMs: number; durationMs: number };

const MIN_MINIMAP_WIDTH_PX = 96;

export const OVERLAY_STYLES: Record<
	string,
	{ label: string; className: string }
> = {
	zoom: { label: "Zoom", className: "bg-violet-500" },
	pan: { label: "Crop", className: "bg-sky-500" },
};

const toSolverBlock = (b: ConvexTimelineBlock) => ({
	id: b._id,
	start: b.startMs / 1000,
	duration: b.durationMs / 1000,
});

export default function TimelineOverlayBlock({
	block,
	laneBlocks,
	laneEndMs,
	frameTimeSec,
	pixelsPerSecond,
	isSelected,
	onSelect,
	onInteractionStart,
	onSeek,
	onTimingPreview,
	onTimingCommit,
	onTimingCancel,
	onUpdateMetadata,
	onDuplicate,
	onDelete,
}: TimelineOverlayBlockProps) {
	const [draft, setDraft] = useState<Timing | null>(null);
	const timing = draft ?? {
		startMs: block.startMs,
		durationMs: block.durationMs,
	};
	const widthPx = msToPx(timing.durationMs, pixelsPerSecond);
	const style = OVERLAY_STYLES[block.blockType] ?? OVERLAY_STYLES.zoom;
	const neighbors = laneBlocks
		.filter((b) => b._id !== block._id)
		.map(toSolverBlock);

	const runDrag = (
		e: React.PointerEvent<HTMLDivElement>,
		timingFor: (dx: number) => Timing | null,
		onClick?: (event: PointerEvent) => void,
	) => {
		onInteractionStart();
		let latest: Timing | null = null;
		startPointerDrag(e, {
			onMove: (dx) => {
				const next = timingFor(dx);
				if (!next) return;
				latest = next;
				setDraft(next);
				onTimingPreview(block._id, next.startMs, next.durationMs);
			},
			onEnd: (_dx, moved, event) => {
				setDraft(null);
				if (moved && latest) {
					onTimingCommit(block._id, latest.startMs, latest.durationMs);
				} else if (!moved) {
					onClick?.(event);
				}
			},
			onCancel: () => {
				setDraft(null);
				onTimingCancel();
			},
		});
	};

	const handleBodyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		if (e.button !== 0) return;
		e.stopPropagation();
		onSelect(block._id);
		const target = e.currentTarget;
		const gaps = computeValidGaps(
			neighbors,
			laneEndMs / 1000,
			block.durationMs / 1000,
			0,
		);
		runDrag(
			e,
			(dx) => {
				const desired = (block.startMs + pxToMs(dx, pixelsPerSecond)) / 1000;
				const start = constrainToValidGaps(
					desired,
					block.durationMs / 1000,
					gaps,
				);
				if (start === null) return null;
				return {
					startMs: Math.round(start * 1000),
					durationMs: block.durationMs,
				};
			},
			(event) => {
				const rect = target.getBoundingClientRect();
				const ratio = Math.max(
					0,
					Math.min(1, (event.clientX - rect.left) / rect.width),
				);
				onSeek(block.startMs + ratio * block.durationMs);
			},
		);
	};

	const handleResizePointerDown = (
		e: React.PointerEvent<HTMLDivElement>,
		edge: "start" | "end",
	) => {
		onSelect(block._id);
		const bounds = computeResizeBounds(
			toSolverBlock(block),
			neighbors,
			edge === "start" ? "left" : "right",
		);
		const endMs = block.startMs + block.durationMs;
		runDrag(e, (dx) => {
			const deltaMs = pxToMs(dx, pixelsPerSecond);
			if (edge === "start") {
				const startMs = Math.max(
					bounds.min * 1000,
					Math.min(endMs - MIN_OVERLAY_DURATION_MS, block.startMs + deltaMs),
				);
				return {
					startMs: Math.round(startMs),
					durationMs: Math.round(endMs - startMs),
				};
			}
			const maxEndMs = Math.min(bounds.max * 1000, Math.max(laneEndMs, endMs));
			const nextEndMs = Math.max(
				block.startMs + MIN_OVERLAY_DURATION_MS,
				Math.min(maxEndMs, endMs + deltaMs),
			);
			return {
				startMs: block.startMs,
				durationMs: Math.round(nextEndMs - block.startMs),
			};
		});
	};

	const zoomLevel =
		block.metadata?.zoomLevel && block.metadata.zoomLevel > 0
			? block.metadata.zoomLevel
			: 1.5;
	const cropW = block.metadata?.cropW ?? 100 / zoomLevel;
	const cropH = block.metadata?.cropH ?? 100 / zoomLevel;
	const focusX =
		block.metadata?.cropX !== undefined ? block.metadata.cropX + cropW / 2 : 50;
	const focusY =
		block.metadata?.cropY !== undefined ? block.metadata.cropY + cropH / 2 : 50;

	const commitFocus = (fx: number, fy: number, persist: boolean) => {
		const w = 100 / zoomLevel;
		const h = 100 / zoomLevel;
		onUpdateMetadata(
			block._id,
			{
				cropX: Math.min(100 - w, Math.max(0, fx - w / 2)),
				cropY: Math.min(100 - h, Math.max(0, fy - h / 2)),
				cropW: w,
				cropH: h,
				zoomLevel,
			},
			persist,
		);
	};

	const showMinimap =
		block.blockType === "zoom" && widthPx >= MIN_MINIMAP_WIDTH_PX;
	const isEditing = draft !== null;

	return (
		<ContextMenu>
			<ContextMenuTrigger asChild>
				<div
					role="button"
					tabIndex={0}
					aria-label={`${style.label} block`}
					aria-pressed={isSelected}
					onPointerDown={handleBodyPointerDown}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							onSelect(block._id);
							onInteractionStart();
							onSeek(block.startMs);
						}
					}}
					onContextMenu={() => onSelect(block._id)}
					className={cn(
						"group absolute top-0 flex cursor-grab items-center gap-1.5 overflow-visible rounded-md px-3 text-white shadow-sm select-none touch-none active:cursor-grabbing",
						style.className,
						isSelected
							? "ring-2 ring-foreground/80"
							: "opacity-85 hover:opacity-100",
						isEditing && "z-20",
					)}
					style={{
						left: msToPx(timing.startMs, pixelsPerSecond),
						width: Math.max(4, widthPx),
						height: OVERLAY_LANE_HEIGHT,
					}}
				>
					{showMinimap && (
						<div
							className="h-[calc(100%-8px)] aspect-video shrink-0"
							onPointerDown={(e) => e.stopPropagation()}
						>
							<ZoomMinimap
								frameTime={frameTimeSec}
								zoomLevel={zoomLevel}
								focusX={focusX}
								focusY={focusY}
								onFocusPreview={(fx, fy) => commitFocus(fx, fy, false)}
								onFocusCommit={(fx, fy) => commitFocus(fx, fy, true)}
							/>
						</div>
					)}
					<span className="truncate text-[11px] font-semibold">
						{style.label}
						{block.blockType === "zoom" && (
							<span className="ml-1 font-normal opacity-80">
								{Math.round(zoomLevel * 100)}%
							</span>
						)}
					</span>
					<TimelineTrimHandle
						edge="start"
						label={`Resize ${style.label.toLowerCase()} start`}
						isVisible={isSelected || isEditing}
						onPointerDown={(e) => handleResizePointerDown(e, "start")}
					/>
					<TimelineTrimHandle
						edge="end"
						label={`Resize ${style.label.toLowerCase()} end`}
						isVisible={isSelected || isEditing}
						onPointerDown={(e) => handleResizePointerDown(e, "end")}
					/>
				</div>
			</ContextMenuTrigger>
			<ContextMenuContent className="w-44">
				<ContextMenuItem onSelect={() => onDuplicate(block._id)}>
					<Copy size={14} />
					Duplicate
				</ContextMenuItem>
				<ContextMenuItem
					variant="destructive"
					onSelect={() => onDelete(block._id)}
				>
					<Trash2 size={14} />
					Delete
					<ContextMenuShortcut>⌫</ContextMenuShortcut>
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}
