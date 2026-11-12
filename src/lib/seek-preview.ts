import { useCompositionStore } from "@/lib/composition-store";
import { isValidDuration } from "@/lib/video-metadata";

/** Seek the preview `<video>` to match a timeline position in ms. */
export function seekPreviewVideo(
	video: HTMLVideoElement | null,
	timeMs: number,
): void {
	if (!video || video.readyState < HTMLMediaElement.HAVE_METADATA) return;

	const compiler = useCompositionStore.getState().compiler;
	const activeVideo = compiler?.getActiveVideoBlock(timeMs);
	// nothing plays here (gap or past the end), so the preview is hidden anyway
	if (!activeVideo) return;

	const trimStart = activeVideo.block.trimStartMs || 0;
	const maxAssetSec = (trimStart + activeVideo.block.durationMs) / 1000 - 0.001;
	let targetTime = Math.min(activeVideo.inAssetTime / 1000, maxAssetSec);

	if (isValidDuration(video.duration)) {
		targetTime = Math.max(0, Math.min(targetTime, video.duration - 0.001));
	}

	if (Math.abs(video.currentTime - targetTime) > 0.01) {
		video.currentTime = targetTime;
	}
}
