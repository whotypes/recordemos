import { getLivePlayheadMs, usePlayheadStore } from "@/lib/playhead-store";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Calls `onFrame` with the playhead position every display frame while
 * playing, and on every playhead change while paused. meant for imperative
 * DOM updates (playhead line, timecode) that would be too costly as renders.
 */
export const useLivePlayhead = (onFrame: (timeMs: number) => void) => {
	const onFrameRef = useRef(onFrame);
	useLayoutEffect(() => {
		onFrameRef.current = onFrame;
	});

	useEffect(() => {
		let rafId = 0;
		const loop = () => {
			onFrameRef.current(getLivePlayheadMs());
			rafId = requestAnimationFrame(loop);
		};
		const sync = (isPlaying: boolean) => {
			cancelAnimationFrame(rafId);
			if (isPlaying) rafId = requestAnimationFrame(loop);
			else onFrameRef.current(usePlayheadStore.getState().playheadMs);
		};

		sync(usePlayheadStore.getState().isPlaying);
		const unsubscribe = usePlayheadStore.subscribe((state, previous) => {
			if (state.isPlaying !== previous.isPlaying) sync(state.isPlaying);
			else if (!state.isPlaying && state.playheadMs !== previous.playheadMs) {
				onFrameRef.current(state.playheadMs);
			}
		});
		return () => {
			cancelAnimationFrame(rafId);
			unsubscribe();
		};
	}, []);
};

export const formatTimecode = (ms: number): string => {
	const totalSeconds = Math.max(0, ms) / 1000;
	const mins = Math.floor(totalSeconds / 60);
	const secs = Math.floor(totalSeconds % 60);
	const hundredths = Math.floor((totalSeconds % 1) * 100);
	return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(hundredths).padStart(2, "0")}`;
};
