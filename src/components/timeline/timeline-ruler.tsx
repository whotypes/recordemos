import type React from "react";
import { memo } from "react";
import { formatRulerLabel, getTickStep, RULER_HEIGHT } from "./timeline-layout";

interface TimelineRulerProps {
	pixelsPerSecond: number;
	widthPx: number;
	onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}

function TimelineRuler({
	pixelsPerSecond,
	widthPx,
	onPointerDown,
}: TimelineRulerProps) {
	const { majorSec, divisions } = getTickStep(pixelsPerSecond);
	const majorPx = majorSec * pixelsPerSecond;
	const minorPx = majorPx / divisions;
	const labelCount = Math.floor(widthPx / majorPx) + 1;

	return (
		<div
			role="slider"
			aria-label="Timeline ruler, click or drag to seek"
			aria-valuemin={0}
			aria-valuemax={Math.round((widthPx / pixelsPerSecond) * 1000)}
			tabIndex={-1}
			onPointerDown={onPointerDown}
			className="relative cursor-ew-resize select-none border-b border-border/60 touch-none"
			style={{
				height: RULER_HEIGHT,
				width: widthPx,
				backgroundImage: `repeating-linear-gradient(to right, color-mix(in oklch, var(--muted-foreground) 40%, transparent) 0 1px, transparent 1px ${minorPx}px)`,
				backgroundSize: `100% 5px`,
				backgroundPosition: "0 100%",
				backgroundRepeat: "no-repeat",
			}}
		>
			{Array.from({ length: labelCount }, (_, index) => {
				const seconds = index * majorSec;
				return (
					<div
						key={seconds}
						className="pointer-events-none absolute bottom-0 h-2.5 border-l border-muted-foreground/60"
						style={{ left: index * majorPx }}
					>
						<span className="absolute -top-3.5 left-1 text-[10px] leading-none tabular-nums text-muted-foreground">
							{formatRulerLabel(seconds, majorSec)}
						</span>
					</div>
				);
			})}
		</div>
	);
}

export default memo(TimelineRuler);
