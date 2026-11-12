// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVideoPlayer } from "./use-video-player";
import { useCompositionStore } from "../composition-store";
import { usePlayheadStore } from "../playhead-store";
import { useVideoPlayerStore } from "../video-player-store";
import type { ConvexTimelineBlock } from "../types/timeline";
import type { Id } from "../../../convex/_generated/dataModel";

const block = (
	id: string,
	startMs: number,
	durationMs: number,
	trimStartMs = 0,
): ConvexTimelineBlock => ({
	_id: id as Id<"timeline_blocks">,
	_creationTime: 0,
	projectId: "p" as Id<"projects">,
	trackId: "t" as Id<"timeline_tracks">,
	assetId: "a" as Id<"assets">,
	blockType: "video",
	startMs,
	durationMs,
	trimStartMs,
	trimEndMs: 0,
	zIndex: 0,
	transforms: { scale: 1, x: 0, y: 0, opacity: 1, rotation: 0 },
	createdAt: 0,
});

let frames: Map<number, FrameRequestCallback>;
let frameId: number;
function tick(timestamp: number) {
	act(() => {
		const pending = [...frames.values()];
		frames.clear();
		for (const frame of pending) frame(timestamp);
	});
}
function mount() {
	const video = document.createElement("video");
	let mediaTime = 0;
	const seek = vi.fn((time: number) => {
		mediaTime = time;
	});
	Object.defineProperty(video, "currentTime", {
		get: () => mediaTime,
		set: seek,
	});
	const { result, rerender } = renderHook(({ src }) => useVideoPlayer(src), {
		initialProps: { src: null as string | null },
	});
	result.current.videoRef.current = video;
	rerender({ src: "blob:test" });
	return {
		video,
		seek,
		decode: (time: number) => {
			mediaTime = time;
		},
	};
}
beforeEach(() => {
	frames = new Map();
	frameId = 0;
	vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
		frames.set(++frameId, cb);
		return frameId;
	});
	vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
	vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
	vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
	vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
	useVideoPlayerStore.setState({ loop: false });
	usePlayheadStore.setState({ isPlaying: false, playheadMs: 0 });
	useCompositionStore.getState().initCompiler([block("first", 0, 5000)]);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("native preview playback clock", () => {
	it("never seeks to catch up when decoding stalls, and follows decoded media time", () => {
		const { seek, decode } = mount();
		act(() => usePlayheadStore.getState().setIsPlaying(true));
		for (let time = 0; time < 3000; time += 16) tick(time);
		expect(seek).not.toHaveBeenCalled();
		expect(usePlayheadStore.getState().playheadMs).toBe(0);
		decode(0.4);
		tick(3100);
		expect(usePlayheadStore.getState().playheadMs).toBe(400);
		expect(seek).not.toHaveBeenCalled();
	});
	it("plays gaps in real time, then stops at the edited end", () => {
		useCompositionStore
			.getState()
			.initCompiler([
				block("first", 1000, 2000, 3000),
				block("second", 5000, 1000, 7000),
			]);
		const { video, seek, decode } = mount();
		act(() => usePlayheadStore.getState().setIsPlaying(true));
		expect(seek).not.toHaveBeenCalled();
		tick(0);
		expect(usePlayheadStore.getState().playheadMs).toBe(0);
		tick(1000);
		expect(video.currentTime).toBe(3);
		expect(usePlayheadStore.getState().playheadMs).toBe(1000);
		decode(3.5);
		tick(1100);
		expect(usePlayheadStore.getState().playheadMs).toBe(1500);
		decode(5);
		tick(1200);
		expect(usePlayheadStore.getState().playheadMs).toBe(3000);
		expect(video.currentTime).toBe(5);
		expect(seek).toHaveBeenCalledTimes(1);
		tick(3200);
		expect(video.currentTime).toBe(7);
		expect(usePlayheadStore.getState().playheadMs).toBe(5000);
		decode(8);
		tick(3300);
		expect(usePlayheadStore.getState().isPlaying).toBe(false);
		expect(usePlayheadStore.getState().playheadMs).toBe(5999);
		expect(seek).toHaveBeenCalledTimes(2);
	});
	it("handles explicit presence navigation while playing without a feedback seek", () => {
		const { seek, decode, video } = mount();
		act(() => usePlayheadStore.getState().setIsPlaying(true));
		act(() => usePlayheadStore.getState().setPlayheadMs(2000, "presence"));
		expect(video.currentTime).toBe(2);
		decode(2.1);
		tick(100);
		expect(usePlayheadStore.getState().playheadMs).toBe(2100);
		expect(seek).toHaveBeenCalledTimes(1);
	});
	it("loops only at the content boundary and cleans up on pause", () => {
		useVideoPlayerStore.setState({ loop: true });
		const { seek, decode, video } = mount();
		act(() => usePlayheadStore.getState().setIsPlaying(true));
		decode(5);
		tick(100);
		expect(video.currentTime).toBe(0);
		expect(usePlayheadStore.getState().isPlaying).toBe(true);
		expect(seek).toHaveBeenCalledTimes(1);
		act(() => usePlayheadStore.getState().setIsPlaying(false));
		expect(frames.size).toBe(0);
	});
	it("settles on the decoded frame when paused, but keeps a seek made in the same gesture", () => {
		const { decode, video } = mount();
		video.setAttribute("src", "blob:test");
		act(() => usePlayheadStore.getState().setIsPlaying(true));
		decode(1.23);
		act(() => usePlayheadStore.getState().setIsPlaying(false));
		expect(usePlayheadStore.getState().playheadMs).toBe(1230);

		act(() => usePlayheadStore.getState().setIsPlaying(true));
		decode(2);
		act(() => {
			usePlayheadStore.getState().setIsPlaying(false);
			usePlayheadStore.getState().setPlayheadMs(4000, "scrub");
		});
		expect(usePlayheadStore.getState().playheadMs).toBe(4000);
	});
	it("does not publish the playhead every display frame or repeatedly call play", () => {
		const { decode, video } = mount();
		act(() => usePlayheadStore.getState().setIsPlaying(true));
		let updates = 0;
		const unsubscribe = usePlayheadStore.subscribe(() => {
			updates++;
		});
		for (let time = 0; time < 1000; time += 16) {
			decode(time / 1000);
			tick(time);
		}
		unsubscribe();
		expect(updates).toBeLessThanOrEqual(20);
		expect(video.play).toHaveBeenCalledTimes(1);
	});
});
