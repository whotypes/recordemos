import { useScreenRecorder } from "@/lib/hooks/use-screen-recorder";
import { useVideoUpload } from "@/lib/hooks/use-video-upload";
import { getSessionMode } from "@/lib/session-mode";
import { useVideoPlayerStore } from "@/lib/video-player-store";
import { useAuth } from "@clerk/tanstack-react-start";
import type { Id } from "convex/_generated/dataModel";
import { useEffect } from "react";
import { toast } from "sonner";
import { create } from "zustand";

const ingestingRecordingRef = { current: false };

const useRecordingIngestStore = create<{
	isIngestingRecording: boolean;
	setIsIngestingRecording: (value: boolean) => void;
}>((set) => ({
	isIngestingRecording: false,
	setIsIngestingRecording: (isIngestingRecording) =>
		set({ isIngestingRecording }),
}));

export const useIsIngestingRecording = () =>
	useRecordingIngestStore((state) => state.isIngestingRecording);

/** Call once from a always-mounted host (e.g. preview canvas). */
export const useRecordingIngest = (projectId?: Id<"projects">) => {
	const { isSignedIn } = useAuth();
	const { recordedVideo, clearRecordedVideo } = useScreenRecorder();
	const { uploadVideoFile, projectVerification } = useVideoUpload(projectId);
	const cloudUploadEnabled = useVideoPlayerStore(
		(state) => state.cloudUploadEnabled,
	);
	const currentClipAssetId = useVideoPlayerStore(
		(state) => state.currentClipAssetId,
	);
	const setCurrentClipAssetId = useVideoPlayerStore(
		(state) => state.setCurrentClipAssetId,
	);
	const isIngestingRecording = useRecordingIngestStore(
		(state) => state.isIngestingRecording,
	);
	const setIsIngestingRecording = useRecordingIngestStore(
		(state) => state.setIsIngestingRecording,
	);

	const sessionMode = getSessionMode({
		isSignedIn: !!isSignedIn,
		projectId,
		cloudUploadEnabled,
	});

	useEffect(() => {
		if (!recordedVideo || ingestingRecordingRef.current) return;

		ingestingRecordingRef.current = true;
		setIsIngestingRecording(true);
		const { blob, fileName, durationMs } = recordedVideo;

		const ingestRecording = async () => {
			if (blob.size === 0) {
				toast.error("Recording failed — no video data was captured");
				return;
			}

			const file = new File([blob], fileName, { type: "video/webm" });
			const replacePreviousAssetId =
				sessionMode === "cloud-synced" && currentClipAssetId
					? currentClipAssetId
					: undefined;

			try {
				if (sessionMode !== "cloud-synced") {
					await uploadVideoFile(file, { recordedDurationMs: durationMs });
				} else {
					if (projectVerification && !projectVerification.valid) {
						toast.error(
							projectVerification.error || "Cannot upload to this project",
						);
						return;
					}

					await uploadVideoFile(file, {
						projectId: projectId as Id<"projects">,
						recordedDurationMs: durationMs,
						replacePreviousAssetId,
						onUploadComplete: (assetId) => {
							setCurrentClipAssetId(assetId);
						},
					});
				}
			} catch (error) {
				console.error("Recording ingest error:", error);
				toast.error("Failed to load recording");
			} finally {
				clearRecordedVideo();
				ingestingRecordingRef.current = false;
				setIsIngestingRecording(false);
			}
		};

		void ingestRecording();
	}, [
		recordedVideo,
		sessionMode,
		projectId,
		projectVerification,
		uploadVideoFile,
		setCurrentClipAssetId,
		clearRecordedVideo,
		currentClipAssetId,
		setIsIngestingRecording,
	]);

	return { isIngestingRecording };
};
