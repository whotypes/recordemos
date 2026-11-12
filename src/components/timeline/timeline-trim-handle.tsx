import { cn } from "@/lib/utils";
import type React from "react";

interface TimelineTrimHandleProps {
	edge: "start" | "end";
	label: string;
	isVisible: boolean;
	onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export default function TimelineTrimHandle({
	edge,
	label,
	isVisible,
	onPointerDown,
}: TimelineTrimHandleProps) {
	return (
		<div
			role="separator"
			aria-label={label}
			aria-orientation="vertical"
			title={label}
			style={{ maxWidth: "25%" }}
			onPointerDown={(e) => {
				if (e.button !== 0) return;
				e.stopPropagation();
				e.preventDefault();
				onPointerDown(e);
			}}
			className={cn(
				"absolute top-0 bottom-0 z-10 flex w-4 cursor-ew-resize touch-none items-center justify-center transition-colors",
				edge === "start" ? "left-0 rounded-l-md" : "right-0 rounded-r-md",
				isVisible ? "bg-white/90" : "bg-black/20 group-hover:bg-white/90",
			)}
		>
			<div
				className={cn(
					"h-1/2 w-0.5 rounded-full",
					isVisible ? "bg-black/50" : "bg-white/80 group-hover:bg-black/50",
				)}
			/>
		</div>
	);
}
