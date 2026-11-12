// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useScreenRecorder } from "./use-screen-recorder";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

const audioTrack = { contentHint: "", stop: vi.fn() };
const videoTrack = { onended: null, stop: vi.fn() };
let audioTracks: (typeof audioTrack)[];
let recorder: RecorderMock;
const getDisplayMedia = vi.fn();
const supportsType = vi.fn();

class RecorderMock {
	static isTypeSupported = supportsType;
	state = "inactive";
	mimeType: string;
	ondataavailable?: (event: { data: Blob }) => void;
	onstop?: () => void;
	onerror?: () => void;
	constructor(
		readonly stream: MediaStream,
		readonly options: MediaRecorderOptions,
	) {
		this.mimeType = options.mimeType ?? "video/webm";
		recorder = this;
	}
	start = vi.fn(() => {
		this.state = "recording";
	});
	requestData = vi.fn();
	stop = vi.fn(() => {
		this.state = "inactive";
		this.ondataavailable?.({ data: new Blob(["recorded data"]) });
		this.onstop?.();
	});
}

beforeEach(() => {
	audioTracks = [audioTrack];
	audioTrack.contentHint = "";
	vi.clearAllMocks();
	supportsType.mockImplementation((type: string) => type.includes("vp9"));
	getDisplayMedia.mockResolvedValue({
		getAudioTracks: () => audioTracks,
		getVideoTracks: () => [videoTrack],
		getTracks: () => [...audioTracks, videoTrack],
	});
	vi.stubGlobal("MediaRecorder", RecorderMock);
	vi.stubGlobal("navigator", { mediaDevices: { getDisplayMedia } });
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

describe("shared-audio recording", () => {
	it("requests unprocessed shared audio and an explicit high-quality Opus configuration", async () => {
		const { result } = renderHook(() => useScreenRecorder());
		await act(async () => result.current.startScreenRecord());
		expect(getDisplayMedia).toHaveBeenCalledWith({
			video: true,
			audio: {
				echoCancellation: false,
				noiseSuppression: false,
				autoGainControl: false,
			},
		});
		expect(audioTrack.contentHint).toBe("music");
		expect(recorder.options).toEqual({
			mimeType: "video/webm;codecs=vp9,opus",
			audioBitsPerSecond: 256_000,
		});
		expect(recorder.start).toHaveBeenCalledWith(250);
		act(() => result.current.stopScreenRecord());
		expect(result.current.recordedVideo?.blob.type).toBe(
			"video/webm;codecs=vp9,opus",
		);
		act(() => result.current.clearRecordedVideo());
	});
	it("falls back to VP8 with Opus when VP9 with audio is unsupported", async () => {
		supportsType.mockImplementation(
			(type: string) => type === "video/webm;codecs=vp8,opus",
		);
		const { result } = renderHook(() => useScreenRecorder());
		await act(async () => result.current.startScreenRecord());
		expect(recorder.options.mimeType).toBe("video/webm;codecs=vp8,opus");
		act(() => {
			result.current.stopScreenRecord();
			result.current.clearRecordedVideo();
		});
	});
	it("still records when the browser/user provides no shared audio", async () => {
		audioTracks = [];
		const { result } = renderHook(() => useScreenRecorder());
		await act(async () => result.current.startScreenRecord());
		expect(recorder.options).toEqual({ mimeType: "video/webm;codecs=vp9" });
		act(() => {
			result.current.stopScreenRecord();
			result.current.clearRecordedVideo();
		});
	});
	it("retains the actual recorder MIME type and releases capture tracks", async () => {
		supportsType.mockReturnValue(false);
		const { result } = renderHook(() => useScreenRecorder());
		await act(async () => result.current.startScreenRecord());
		expect(recorder.options.mimeType).toBe("video/webm");
		recorder.mimeType = "video/webm;codecs=vp8,opus";
		act(() => result.current.stopScreenRecord());
		expect(result.current.recordedVideo?.blob.type).toBe(recorder.mimeType);
		expect(audioTrack.stop).toHaveBeenCalledOnce();
		expect(videoTrack.stop).toHaveBeenCalledOnce();
		act(() => result.current.clearRecordedVideo());
	});
});
