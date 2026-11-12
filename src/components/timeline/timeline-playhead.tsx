import { useLivePlayhead } from "@/lib/hooks/use-live-playhead";
import { getLivePlayheadMs, usePlayheadStore } from "@/lib/playhead-store";
import type React from "react";
import { useLayoutEffect, useRef } from "react";
import { msToPx, RULER_HEIGHT } from "./timeline-layout";

interface TimelinePlayheadProps {
	pixelsPerSecond: number;
	scrollRef: React.RefObject<HTMLDivElement | null>;
	onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}

const FOLLOW_MARGIN_PX = 48;

export default function TimelinePlayhead({
	pixelsPerSecond,
	scrollRef,
	onPointerDown,
}: TimelinePlayheadProps) {
	const ref = useRef<HTMLDivElement>(null);

	const position = (timeMs: number) => {
		const el = ref.current;
		if (!el) return;
		const x = msToPx(timeMs, pixelsPerSecond);
		el.style.transform = `translateX(${x}px)`;

		// page the view along with playback once the playhead leaves it
		const scroller = scrollRef.current;
		if (!scroller || !usePlayheadStore.getState().isPlaying) return;
		const viewEnd = scroller.scrollLeft + scroller.clientWidth;
		if (x > viewEnd - FOLLOW_MARGIN_PX || x < scroller.scrollLeft) {
			scroller.scrollLeft = Math.max(0, x - FOLLOW_MARGIN_PX);
		}
	};

	useLivePlayhead(position);
	useLayoutEffect(() => {
		position(getLivePlayheadMs());
	});

	return (
		<div
			ref={ref}
			className="pointer-events-none absolute top-0 bottom-0 left-0 z-30 will-change-transform"
		>
			<div className="absolute top-0 bottom-0 -left-px w-0.5 bg-primary shadow-[0_0_6px_var(--primary)]" />
			<div
				role="presentation"
				onPointerDown={onPointerDown}
				className="pointer-events-auto absolute -left-[7px] flex cursor-ew-resize touch-none flex-col items-center"
				style={{ top: RULER_HEIGHT - 16 }}
			>
				<div className="h-3 w-3.5 rounded-t-[3px] bg-primary" />
				<div className="h-0 w-0 border-x-[7px] border-t-[5px] border-x-transparent border-t-primary" />
			</div>
		</div>
	);
}
