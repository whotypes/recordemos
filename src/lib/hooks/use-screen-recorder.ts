import { useCallback } from "react";
import { toast } from "sonner";
import { create } from "zustand";

export interface RecordedVideo {
	blob: Blob;
	fileName: string;
	durationMs: number;
}

type ScreenRecorderState = {
	isRecording: boolean;
	recordedVideo: RecordedVideo | null;
	setIsRecording: (isRecording: boolean) => void;
	setRecordedVideo: (recordedVideo: RecordedVideo | null) => void;
};

const useScreenRecorderStore = create<ScreenRecorderState>((set) => ({
	isRecording: false,
	recordedVideo: null,
	setIsRecording: (isRecording) => set({ isRecording }),
	setRecordedVideo: (recordedVideo) => set({ recordedVideo }),
}));

const mediaRecorderRef: { current: MediaRecorder | null } = { current: null };
const streamRef: { current: MediaStream | null } = { current: null };
const chunksRef: { current: BlobPart[] } = { current: [] };
const recordingStartMsRef: { current: number | null } = { current: null };

const isPermissionDenied = (err: unknown): boolean => {
	if (err instanceof DOMException && err.name === "NotAllowedError") {
		return true;
	}
	return err instanceof Error && err.name === "NotAllowedError";
};

const cleanupStream = () => {
	if (streamRef.current) {
		for (const track of streamRef.current.getTracks()) {
			track.stop();
		}
		streamRef.current = null;
	}
};

export const useScreenRecorder = () => {
	const isRecording = useScreenRecorderStore((state) => state.isRecording);
	const recordedVideo = useScreenRecorderStore((state) => state.recordedVideo);
	const setIsRecording = useScreenRecorderStore(
		(state) => state.setIsRecording,
	);
	const setRecordedVideo = useScreenRecorderStore(
		(state) => state.setRecordedVideo,
	);

	const startScreenRecord = useCallback(async () => {
		try {
			if (!navigator.mediaDevices?.getDisplayMedia) {
				toast.error("Your browser does not support screen recording");
				return;
			}

			chunksRef.current = [];
			recordingStartMsRef.current = performance.now();

			// Preserve shared music/system audio instead of applying speech processing.
			const stream = await navigator.mediaDevices.getDisplayMedia({
				video: true,
				audio: {
					echoCancellation: false,
					noiseSuppression: false,
					autoGainControl: false,
				},
			});

			streamRef.current = stream;
			setIsRecording(true);

			const audioTracks = stream.getAudioTracks();
			for (const track of audioTracks) {
				track.contentHint = "music";
			}
			const hasAudio = audioTracks.length > 0;
			const mimeTypes = hasAudio
				? ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus"]
				: ["video/webm;codecs=vp9", "video/webm;codecs=vp8"];
			const mimeType =
				mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) ??
				"video/webm";

			const mediaRecorder = new MediaRecorder(stream, {
				mimeType,
				// Give stereo/tab audio room to preserve high-frequency detail.
				...(hasAudio ? { audioBitsPerSecond: 256_000 } : {}),
			});
			mediaRecorderRef.current = mediaRecorder;

			mediaRecorder.ondataavailable = (event) => {
				if (event.data && event.data.size > 0) {
					chunksRef.current.push(event.data);
				}
			};

			mediaRecorder.onstop = () => {
				const startMs = recordingStartMsRef.current ?? performance.now();
				const durationMs = Math.max(0, Math.round(performance.now() - startMs));
				recordingStartMsRef.current = null;

				const blob = new Blob(chunksRef.current, {
					type: mediaRecorder.mimeType || mimeType,
				});
				chunksRef.current = [];
				mediaRecorderRef.current = null;
				cleanupStream();
				setIsRecording(false);

				if (blob.size === 0) {
					console.error("Screen recording produced empty blob");
					toast.error("Recording failed — no video data was captured");
					return;
				}

				const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
				const fileName = `screen-recording-${timestamp}.webm`;
				setRecordedVideo({ blob, fileName, durationMs });
			};

			mediaRecorder.onerror = () => {
				recordingStartMsRef.current = null;
				setIsRecording(false);
			};

			// timesliced capture so chunks are available even if stop races the final flush
			mediaRecorder.start(250);

			const [videoTrack] = stream.getVideoTracks();
			if (videoTrack) {
				videoTrack.onended = () => {
					if (mediaRecorder.state !== "inactive") {
						mediaRecorder.stop();
					}
				};
			}
		} catch (err) {
			console.error("Screen capture error:", err);
			recordingStartMsRef.current = null;
			setIsRecording(false);
			mediaRecorderRef.current = null;
			cleanupStream();

			if (isPermissionDenied(err)) {
				toast.error("Screen recording permission was denied");
				return;
			}

			toast.error("Failed to start screen recording");
		}
	}, [setIsRecording, setRecordedVideo]);

	const stopScreenRecord = useCallback(() => {
		const recorder = mediaRecorderRef.current;
		if (!recorder || recorder.state === "inactive") {
			return;
		}
		try {
			const r = recorder as MediaRecorder & { requestData?: () => void };
			r.requestData?.();
		} catch {
			/* ignore */
		}
		recorder.stop();
		// stream tracks are stopped in onstop after the final chunk is flushed
	}, []);

	const clearRecordedVideo = useCallback(() => {
		setRecordedVideo(null);
	}, [setRecordedVideo]);

	return {
		startScreenRecord,
		stopScreenRecord,
		isRecording,
		recordedVideo,
		clearRecordedVideo,
	};
};
