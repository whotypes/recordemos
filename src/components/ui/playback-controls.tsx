import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatTimecode, useLivePlayhead } from "@/lib/hooks/use-live-playhead";
import {
	Pause,
	Play,
	Repeat,
	Scissors,
	SkipBack,
	Volume2,
	VolumeX,
} from "lucide-react";
import type React from "react";
import { useRef } from "react";

interface PlaybackControlsProps {
	hasVideo: boolean;
	videoDuration: number;
	isPlaying: boolean;
	loop: boolean;
	muted: boolean;
	onPlayPause: () => void;
	onSplit: () => void;
	onSkipToStart: () => void;
	onToggleLoop: () => void;
	onToggleMute: () => void;
}

interface ControlButtonProps {
	label: string;
	shortcut?: string;
	onClick: () => void;
	isActive?: boolean;
	children: React.ReactNode;
}

const ControlButton = ({
	label,
	shortcut,
	onClick,
	isActive = false,
	children,
}: ControlButtonProps) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<button
				type="button"
				onClick={onClick}
				aria-label={label}
				className={`p-1.5 hover:bg-accent rounded transition-colors ${
					isActive
						? "text-primary"
						: "text-muted-foreground hover:text-foreground"
				}`}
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

const LiveTimecode = () => {
	const ref = useRef<HTMLSpanElement>(null);
	useLivePlayhead((timeMs) => {
		if (ref.current) ref.current.textContent = formatTimecode(timeMs);
	});
	return <span ref={ref}>{formatTimecode(0)}</span>;
};

export default function PlaybackControls({
	hasVideo,
	videoDuration,
	isPlaying,
	loop,
	muted,
	onPlayPause,
	onSplit,
	onSkipToStart,
	onToggleLoop,
	onToggleMute,
}: PlaybackControlsProps) {
	const playPauseLabel = isPlaying ? "Pause" : "Play";

	return (
		<TooltipProvider>
			<div className="flex items-center gap-2">
				<div className="flex gap-1">
					<ControlButton
						label="Skip to start"
						shortcut="Home"
						onClick={onSkipToStart}
					>
						<SkipBack size={16} />
					</ControlButton>
					<ControlButton
						label={playPauseLabel}
						shortcut="Space"
						onClick={onPlayPause}
					>
						{isPlaying ? <Pause size={16} /> : <Play size={16} />}
					</ControlButton>
				</div>

				<div className="text-xs font-mono text-foreground min-w-fit tracking-tight tabular-nums">
					{hasVideo ? (
						<>
							<LiveTimecode />
							<span className="text-muted-foreground">
								{" / "}
								{formatTimecode(videoDuration * 1000)}
							</span>
						</>
					) : (
						"--:-- / --:--"
					)}
				</div>

				<div className="flex gap-1">
					<ControlButton label="Split clip" shortcut="S" onClick={onSplit}>
						<Scissors size={16} />
					</ControlButton>
					<ControlButton
						label={loop ? "Disable loop" : "Enable loop"}
						onClick={onToggleLoop}
						isActive={loop}
					>
						<Repeat size={16} />
					</ControlButton>
					<ControlButton
						label={muted ? "Unmute" : "Mute"}
						onClick={onToggleMute}
					>
						{muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
					</ControlButton>
				</div>
			</div>
		</TooltipProvider>
	);
}
