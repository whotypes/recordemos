// @vitest-environment jsdom
import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@clerk/tanstack-react-start", () => ({
	useAuth: () => ({ isSignedIn: false }),
}));
vi.mock("convex/react", () => ({
	useQuery: () => undefined,
	useMutation: () =>
		Object.assign(vi.fn(), { withOptimisticUpdate: () => vi.fn() }),
}));
import { useTimelineBlocks } from "./use-timeline-blocks";
import { useLocalTimelineStore } from "../local-timeline-store";
import { useVideoPlayerStore } from "../video-player-store";
import { useCompositionStore } from "../composition-store";
import { getSourceDurationMs } from "../timeline-ripple";

beforeEach(() => {
	useVideoPlayerStore.setState({
		videoDuration: 10,
		cloudUploadEnabled: false,
	});
	useLocalTimelineStore.getState().initializeLocalTimeline(10);
});
afterEach(cleanup);
const setup = () => renderHook(() => useTimelineBlocks(null, null, vi.fn()));
describe("timeline editing consistency", () => {
	it("splits into two valid source windows and ignores microscopic cuts", async () => {
		const { result } = setup();
		await act(async () => {
			await result.current.splitAt(0.4);
		});
		expect(result.current.sourceBlocks).toHaveLength(1);
		await act(async () => {
			await result.current.splitAt(4000);
		});
		const [a, b] = result.current.sourceBlocks;
		expect([a.durationMs, a.trimEndMs, b.trimStartMs, b.durationMs]).toEqual([
			4000, 6000, 4000, 6000,
		]);
		expect(getSourceDurationMs(a, 0)).toBe(10000);
		expect(getSourceDurationMs(b, 0)).toBe(10000);
	});
	it("keeps the next clip in place when a trim opens a gap", async () => {
		const { result } = setup();
		await act(async () => {
			await result.current.splitAt(4000);
		});
		const [a, b] = result.current.sourceBlocks;
		act(() => result.current.previewBlock(a._id, { durationMs: 2000 }));
		const compiler = useCompositionStore.getState().compiler!;
		expect(compiler.getActiveVideoBlock(2500)).toBeNull();
		expect(compiler.getActiveVideoBlock(4500)?.block._id).toBe(b._id);
		expect(compiler.getPlaybackEndMs()).toBe(10000);
		act(() => result.current.cancelPreview());
		expect(compiler.getPlaybackEndMs()).toBe(10000);
		expect(compiler.getActiveVideoBlock(2500)?.block._id).toBe(a._id);
		await act(async () => {
			await result.current.trimVideoClip(a._id, {
				trimStartMs: 0,
				durationMs: 2000,
			});
		});
		expect(compiler.getActiveVideoBlock(2500)).toBeNull();
		expect(compiler.getActiveVideoBlock(4500)?.inAssetTime).toBe(4500);
	});
	it("moves one clip without pulling the other and can leave or close the hole", async () => {
		const { result } = setup();
		await act(async () => {
			await result.current.splitAt(4000);
		});
		const tail = result.current.sourceBlocks[1];
		await act(async () => {
			await result.current.moveVideoClip(tail._id, 6000);
		});
		expect(result.current.sourceBlocks.map((item) => item.startMs)).toEqual([
			0, 6000,
		]);
		await act(async () => {
			await result.current.deleteBlock(result.current.sourceBlocks[0]._id);
		});
		expect(result.current.sourceBlocks.map((item) => item.startMs)).toEqual([
			6000,
		]);
	});
	it("pulls the later clip back when a delete ripples", async () => {
		const { result } = setup();
		await act(async () => {
			await result.current.splitAt(4000);
		});
		const headId = result.current.sourceBlocks[0]._id;
		const tailId = result.current.sourceBlocks[1]._id;
		await act(async () => {
			await result.current.moveVideoClip(tailId, 6000);
		});
		await act(async () => {
			await result.current.deleteBlock(headId, true);
		});
		expect(result.current.sourceBlocks).toHaveLength(1);
		expect(result.current.sourceBlocks[0]?.startMs).toBe(2000);
	});
});
