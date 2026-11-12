import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuShortcut,
	ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { formatTimecode } from "@/lib/hooks/use-live-playhead";
import { startPointerDrag } from "@/lib/pointer-drag";
import type { TrimEdge } from "@/lib/timeline-ripple";
import type { ConvexTimelineBlock } from "@/lib/types/timeline";
import { cn } from "@/lib/utils";
import { Scissors, Trash2 } from "lucide-react";
import type React from "react";
import { useState } from "react";
import ClipFilmstrip from "./clip-filmstrip";
import { msToPx, pxToMs, VIDEO_LANE_HEIGHT } from "./timeline-layout";
import TimelineTrimHandle from "./timeline-trim-handle";

export type { TrimEdge };

interface TimelineVideoClipProps {
	clip: ConvexTimelineBlock;
	videoSrc: string | null;
	pixelsPerSecond: number;
	isSelected: boolean;
	onSelect: (blockId: string) => void;
	onSeek: (timeMs: number) => void;
	onInteractionStart: () => void;
	onTrimPreview: (blockId: string, edge: TrimEdge, deltaMs: number) => void;
	onTrimCommit: (blockId: string, edge: TrimEdge, deltaMs: number) => void;
	onTrimCancel: () => void;
	onMovePreview: (blockId: string, desiredStartMs: number) => void;
	onMoveCommit: (blockId: string, desiredStartMs: number) => void;
	onMoveCancel: () => void;
	onSplit: (timeMs: number) => void;
	onDelete: (blockId: string) => void;
}

type ClipDrag =
	| { mode: "move" }
	| { mode: "trim-start" }
	| { mode: "trim-end" };

const TRIM_EDGE_PX = 18;

const clamp = (value: number, min: number, max: number) =>
	Math.max(min, Math.min(max, value));

export default function TimelineVideoClip({
	clip,
	videoSrc,
	pixelsPerSecond,
	isSelected,
	onSelect,
	onSeek,
	onInteractionStart,
	onTrimPreview,
	onTrimCommit,
	onTrimCancel,
	onMovePreview,
	onMoveCommit,
	onMoveCancel,
	onSplit,
	onDelete,
}: TimelineVideoClipProps) {
	const [drag, setDrag] = useState<ClipDrag | null>(null);
	const [contextTimeMs, setContextTimeMs] = useState<number | null>(null);

	const widthPx = Math.max(2, msToPx(clip.durationMs, pixelsPerSecond));

	const timeAtClientX = (target: HTMLElement, clientX: number) => {
		const rect = target.getBoundingClientRect();
		const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
		return clip.startMs + ratio * clip.durationMs;
	};

	const handleBodyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		if (e.button !== 0) return;
		e.stopPropagation();
		const target = e.currentTarget;
		const rect = target.getBoundingClientRect();
		const fromLeft = e.clientX - rect.left;
		onSelect(clip._id);
		onInteractionStart();
		const edgeWidth = Math.min(TRIM_EDGE_PX, rect.width / 4);
		if (fromLeft <= edgeWidth) {
			handleTrimPointerDown(e, "start");
			return;
		}
		if (rect.right - e.clientX <= edgeWidth) {
			handleTrimPointerDown(e, "end");
			return;
		}
		const originStartMs = clip.startMs;
		startPointerDrag(e, {
			onMove: (dx) => {
				setDrag({ mode: "move" });
				onMovePreview(clip._id, originStartMs + pxToMs(dx, pixelsPerSecond));
			},
			onEnd: (dx, moved, event) => {
				setDrag(null);
				if (!moved) {
					onSeek(timeAtClientX(target, event.clientX));
					onMoveCancel();
					return;
				}
				onMoveCommit(clip._id, originStartMs + pxToMs(dx, pixelsPerSecond));
			},
			onCancel: () => {
				setDrag(null);
				onMoveCancel();
			},
		});
	};

	const handleTrimPointerDown = (
		e: React.PointerEvent<HTMLDivElement>,
		edge: TrimEdge,
	) => {
		onSelect(clip._id);
		onInteractionStart();

		startPointerDrag(e, {
			onMove: (dx) => {
				setDrag({ mode: edge === "start" ? "trim-start" : "trim-end" });
				onTrimPreview(clip._id, edge, pxToMs(dx, pixelsPerSecond));
			},
			onEnd: (dx, moved) => {
				setDrag(null);
				if (moved) onTrimCommit(clip._id, edge, pxToMs(dx, pixelsPerSecond));
				else onTrimCancel();
			},
			onCancel: () => {
				setDrag(null);
				onTrimCancel();
			},
		});
	};

	const isTrimming = drag?.mode === "trim-start" || drag?.mode === "trim-end";

	return (
		<ContextMenu
			onOpenChange={(open) => {
				if (!open) setContextTimeMs(null);
			}}
		>
			<ContextMenuTrigger asChild>
				<div
					role="button"
					tabIndex={0}
					aria-label={`Video clip, ${formatTimecode(clip.durationMs)} long`}
					aria-pressed={isSelected}
					onPointerDown={handleBodyPointerDown}
					onKeyDown={(e) => {
						if (e.key === "Enter") {
							e.preventDefault();
							onSelect(clip._id);
							onInteractionStart();
							onSeek(clip.startMs);
						}
					}}
					onContextMenu={(e) => {
						onSelect(clip._id);
						setContextTimeMs(timeAtClientX(e.currentTarget, e.clientX));
					}}
					className={cn(
						"group absolute top-0 cursor-grab overflow-hidden rounded-md bg-neutral-800 shadow-sm ring-1 ring-black/20 select-none touch-none active:cursor-grabbing",
						isSelected && "ring-2 ring-primary",
						drag?.mode === "move" && "z-20 opacity-90 shadow-xl",
					)}
					style={{
						left: msToPx(clip.startMs, pixelsPerSecond),
						width: widthPx,
						height: VIDEO_LANE_HEIGHT,
					}}
				>
					{videoSrc && (
						<ClipFilmstrip
							src={videoSrc}
							trimStartMs={clip.trimStartMs}
							durationMs={clip.durationMs}
							widthPx={widthPx}
							heightPx={VIDEO_LANE_HEIGHT}
						/>
					)}
					<div className="pointer-events-none absolute inset-x-0 top-0 flex h-5 items-center bg-linear-to-b from-black/60 to-transparent px-3">
						<span className="truncate text-[10px] font-semibold tabular-nums text-white/90">
							{formatTimecode(clip.durationMs)}
						</span>
					</div>
					{isTrimming && (
						<div className="pointer-events-none absolute inset-0 bg-primary/15" />
					)}
					<TimelineTrimHandle
						edge="start"
						label="Trim clip start"
						isVisible={isSelected || isTrimming}
						onPointerDown={(e) => handleTrimPointerDown(e, "start")}
					/>
					<TimelineTrimHandle
						edge="end"
						label="Trim clip end"
						isVisible={isSelected || isTrimming}
						onPointerDown={(e) => handleTrimPointerDown(e, "end")}
					/>
				</div>
			</ContextMenuTrigger>
			<ContextMenuContent className="w-44">
				<ContextMenuItem
					disabled={contextTimeMs === null}
					onSelect={() => {
						if (contextTimeMs !== null) onSplit(contextTimeMs);
					}}
				>
					<Scissors size={14} />
					Split here
				</ContextMenuItem>
				<ContextMenuItem
					variant="destructive"
					onSelect={() => onDelete(clip._id)}
				>
					<Trash2 size={14} />
					Delete clip
					<ContextMenuShortcut>⌫</ContextMenuShortcut>
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}
