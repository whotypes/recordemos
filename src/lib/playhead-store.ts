import { create } from "zustand";
import { clampPlayheadMs } from "./playback-bounds";

interface PlayheadState {
	// canonical timeline time in milliseconds
	playheadMs: number;

	// playback state
	isPlaying: boolean;

	// actions
	setPlayheadMs: (
		timeMs: number,
		reason?: "scrub" | "presence" | "block-move" | "playback" | "init",
	) => void;
	setIsPlaying: (playing: boolean) => void;

	// helper to get time in seconds
	getPlayheadSeconds: () => number;
}

// the store is published at a reduced rate during playback so React consumers
// don't re-render every display frame; visuals that need per-frame motion
// (playhead line, timecode) read this value from a rAF loop instead.
let livePlayheadMs = 0;

export const getLivePlayheadMs = () => livePlayheadMs;

export const setLivePlayheadMs = (timeMs: number) => {
	livePlayheadMs = clampPlayheadMs(timeMs);
};

export const usePlayheadStore = create<PlayheadState>((set, get) => ({
	playheadMs: 0,
	isPlaying: false,

	setPlayheadMs: (timeMs, reason = "playback") => {
		const clamped = clampPlayheadMs(timeMs);

		// optional: log for debugging sync issues
		if (process.env.NODE_ENV === "development" && reason !== "playback") {
			console.log(
				`[PLAYHEAD] Set to ${(clamped / 1000).toFixed(3)}s (reason: ${reason})`,
			);
		}

		livePlayheadMs = clamped;
		set({ playheadMs: clamped });
	},

	setIsPlaying: (playing) => {
		set({ isPlaying: playing });
	},

	getPlayheadSeconds: () => {
		return get().playheadMs / 1000;
	},
}));
