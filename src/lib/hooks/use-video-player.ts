import { useCompositionStore } from "@/lib/composition-store";
import { isValidDuration } from "@/lib/video-metadata";
import { setLivePlayheadMs, usePlayheadStore } from "@/lib/playhead-store";
import { seekPreviewVideo } from "@/lib/seek-preview";
import { useTimelineDurationStore } from "@/lib/timeline-duration-store";
import { useVideoPlayerStore } from "@/lib/video-player-store";
import { useEffect, useRef } from "react";
import type { CompiledBlock } from "@/lib/timeline-compiler";

export { getDeadZoneStopMs } from "@/lib/playback-bounds";

export const useVideoPlayer = (videoSrc: string | null) => {
	const videoRef = useRef<HTMLVideoElement>(null);
	const loop = useVideoPlayerStore((s) => s.loop);
	const isPlaying = usePlayheadStore((s) => s.isPlaying);

	useEffect(() => {
		const video = videoRef.current;
		if (!video || !videoSrc) return;
		const metadata = () => {
			if (!isValidDuration(video.duration)) return;
			useVideoPlayerStore.getState().setVideoDuration(video.duration);
			useTimelineDurationStore.getState().setVideoDuration(video.duration);
		};
		video.addEventListener("loadedmetadata", metadata);
		video.load();
		return () => {
			video.pause();
			video.removeEventListener("loadedmetadata", metadata);
		};
	}, [videoSrc]);

	// while paused, the frame follows both the playhead and edits to the clip
	// under it (trims move the in-point without moving the playhead)
	useEffect(() => {
		const video = videoRef.current;
		if (!video || !videoSrc || isPlaying) return;

		const sync = () =>
			seekPreviewVideo(video, usePlayheadStore.getState().playheadMs);
		const unsubscribePlayhead = usePlayheadStore.subscribe(
			(state, previous) => {
				if (state.playheadMs !== previous.playheadMs) sync();
			},
		);
		const unsubscribeComposition = useCompositionStore.subscribe(
			(state, previous) => {
				if (state.activeVideoBlock !== previous.activeVideoBlock) sync();
			},
		);
		video.addEventListener("loadedmetadata", sync);
		sync();
		return () => {
			unsubscribePlayhead();
			unsubscribeComposition();
			video.removeEventListener("loadedmetadata", sync);
		};
	}, [videoSrc, isPlaying]);

	useEffect(() => {
		const video = videoRef.current;
		if (!video || !videoSrc) return;
		if (!isPlaying) {
			video.pause();
			return;
		}

		let rafId = 0;
		let disposed = false;
		let publishing = false;
		let lastPublish = -Infinity;
		let active: CompiledBlock | null = null;
		let pendingGapMs: number | null = null;
		let gapClock: { originMs: number; originTimestamp: number } | null = null;

		const publish = (timeMs: number) => {
			publishing = true;
			usePlayheadStore.getState().setPlayheadMs(timeMs, "playback");
			useCompositionStore.getState().computeActiveBlock(timeMs);
			publishing = false;
		};
		const stop = (timeMs: number) => {
			pendingGapMs = null;
			gapClock = null;
			publish(Math.max(0, timeMs));
			video.pause();
			usePlayheadStore.getState().setIsPlaying(false);
		};
		const play = () => {
			video.play().catch(() => {
				if (!disposed) usePlayheadStore.getState().setIsPlaying(false);
			});
		};
		const schedule = () => {
			if (disposed || !usePlayheadStore.getState().isPlaying) return;
			rafId = requestAnimationFrame(update);
		};
		// Empty ranges keep the timeline clock running. The media clock only
		// runs inside a clip, and a stall never becomes a catch-up seek.
		const navigate = (timeMs: number) => {
			const compiler = useCompositionStore.getState().compiler;
			const nextActive = compiler?.getActiveVideoBlock(timeMs) ?? null;
			if (!nextActive) {
				const end = compiler?.getPlaybackEndMs() ?? 0;
				if (!compiler || end <= 0 || timeMs >= end) {
					active = null;
					stop(end > 0 ? Math.min(timeMs, end - 1) : timeMs);
					return;
				}
				active = null;
				gapClock = null;
				pendingGapMs = timeMs;
				video.pause();
				publish(timeMs);
				return;
			}
			pendingGapMs = null;
			gapClock = null;
			active = nextActive;
			const targetSec = active.inAssetTime / 1000;
			if (Math.abs(video.currentTime - targetSec) > 0.01) {
				video.currentTime = targetSec;
			}
			publish(timeMs);
			play();
		};
		const leaveClip = (timestamp: number) => {
			if (!active) return;
			const compiler = useCompositionStore.getState().compiler;
			const endMs = active.visibleEnd;
			if (compiler?.getActiveVideoBlock(endMs)) {
				navigate(endMs);
				return;
			}
			if (compiler?.getNextVideoBlock(endMs)) {
				active = null;
				pendingGapMs = null;
				gapClock = { originMs: endMs, originTimestamp: timestamp };
				video.pause();
				publish(endMs);
				return;
			}
			if (loop && compiler) navigate(0);
			else stop(endMs - 1);
		};
		const update = (timestamp: number) => {
			if (disposed || !usePlayheadStore.getState().isPlaying) return;
			if (pendingGapMs !== null) {
				gapClock = { originMs: pendingGapMs, originTimestamp: timestamp };
				pendingGapMs = null;
				active = null;
			}
			if (gapClock) {
				const compiler = useCompositionStore.getState().compiler;
				const end = compiler?.getPlaybackEndMs() ?? 0;
				const nextStart = compiler?.getNextVideoBlock(
					gapClock.originMs,
				)?.visibleStart;
				const boundary =
					nextStart === undefined ? end : Math.min(nextStart, end);
				const timeMs =
					gapClock.originMs + (timestamp - gapClock.originTimestamp);
				if (timeMs >= boundary) {
					gapClock = null;
					if (timeMs >= end || end <= 0) {
						if (loop && end > 0) navigate(0);
						else stop(Math.max(0, end - 1));
					} else {
						navigate(Math.min(timeMs, Math.max(0, end - 1)));
					}
				} else {
					const visibleMs = Math.max(0, timeMs);
					setLivePlayheadMs(visibleMs);
					if (timestamp - lastPublish >= 50) {
						publish(visibleMs);
						lastPublish = timestamp;
					}
				}
				schedule();
				return;
			}
			if (active && !video.seeking) {
				const timeMs =
					active.visibleStart +
					video.currentTime * 1000 -
					(active.block.trimStartMs ?? 0);
				if (timeMs >= active.visibleEnd || video.ended) leaveClip(timestamp);
				else {
					const visibleMs = Math.max(active.visibleStart, timeMs);
					setLivePlayheadMs(visibleMs);
					if (timestamp - lastPublish >= 50) {
						// store updates at 20 Hz, independently of native video frame delivery.
						publish(visibleMs);
						lastPublish = timestamp;
					}
				}
			}
			schedule();
		};
		const onError = () => usePlayheadStore.getState().setIsPlaying(false);
		let seekedAfterStop = false;
		const unsubscribe = usePlayheadStore.subscribe((state, previous) => {
			if (publishing || state.playheadMs === previous.playheadMs) return;
			if (state.isPlaying) navigate(state.playheadMs);
			else seekedAfterStop = true;
		});
		// the store lags the decoder by up to one publish interval; leave the
		// playhead on the exact frame we stopped on so pausing never re-seeks,
		// unless something already moved it (e.g. pause-and-scrub in one gesture)
		const settle = () => {
			if (!active || video.seeking || seekedAfterStop) return;
			if (video.getAttribute("src") !== videoSrc) return;
			const timeMs =
				active.visibleStart +
				video.currentTime * 1000 -
				(active.block.trimStartMs ?? 0);
			publish(
				Math.min(active.visibleEnd - 1, Math.max(active.visibleStart, timeMs)),
			);
		};
		video.addEventListener("error", onError);
		navigate(usePlayheadStore.getState().playheadMs);
		rafId = requestAnimationFrame(update);
		return () => {
			disposed = true;
			cancelAnimationFrame(rafId);
			unsubscribe();
			video.removeEventListener("error", onError);
			video.pause();
			settle();
		};
	}, [videoSrc, isPlaying, loop]);

	return { videoRef };
};
