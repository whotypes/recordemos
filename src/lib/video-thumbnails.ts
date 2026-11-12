const MAX_THUMBNAIL_DIM = 240;

const thumbnailCache = new Map<string, Promise<string | null>>();
const decoders = new Map<string, HTMLVideoElement>();
const decoderQueues = new Map<string, Promise<unknown>>();

const getDecoder = (src: string): HTMLVideoElement => {
	const existing = decoders.get(src);
	if (existing) return existing;

	const video = document.createElement("video");
	video.crossOrigin = "anonymous";
	video.muted = true;
	video.playsInline = true;
	video.preload = "auto";
	video.src = src;
	decoders.set(src, video);
	return video;
};

const waitForEvent = (
	video: HTMLVideoElement,
	event: "loadeddata" | "seeked",
) =>
	new Promise<void>((resolve, reject) => {
		const handleError = () => {
			cleanup();
			reject(new Error("video decode failed"));
		};
		const handleEvent = () => {
			cleanup();
			resolve();
		};
		const cleanup = () => {
			video.removeEventListener(event, handleEvent);
			video.removeEventListener("error", handleError);
		};
		video.addEventListener(event, handleEvent, { once: true });
		video.addEventListener("error", handleError, { once: true });
	});

const captureFrame = async (
	src: string,
	timeSec: number,
): Promise<string | null> => {
	const video = getDecoder(src);
	if (video.readyState < 2) await waitForEvent(video, "loadeddata");

	const duration = Number.isFinite(video.duration) ? video.duration : timeSec;
	const target = Math.min(Math.max(0, timeSec), Math.max(0, duration - 0.05));
	if (Math.abs(video.currentTime - target) > 0.001) {
		const seeked = waitForEvent(video, "seeked");
		video.currentTime = target;
		await seeked;
	}

	const { videoWidth: w, videoHeight: h } = video;
	if (!w || !h) return null;

	const ratio = Math.min(MAX_THUMBNAIL_DIM / w, MAX_THUMBNAIL_DIM / h, 1);
	const canvas = document.createElement("canvas");
	canvas.width = Math.round(w * ratio);
	canvas.height = Math.round(h * ratio);
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
	return canvas.toDataURL("image/jpeg", 0.7);
};

/**
 * Decoded frame of `src` at `timeSec` as a data URL. captures for the same
 * source are serialized through one hidden decoder so a filmstrip can request
 * dozens of frames without spawning a video element per frame.
 */
export const getVideoThumbnail = (
	src: string,
	timeSec: number,
): Promise<string | null> => {
	const key = `${src}@${timeSec.toFixed(2)}`;
	const cached = thumbnailCache.get(key);
	if (cached) return cached;

	const previous = decoderQueues.get(src) ?? Promise.resolve();
	const capture = previous
		.catch(() => undefined)
		.then(() => captureFrame(src, timeSec))
		.catch(() => null);
	decoderQueues.set(src, capture);
	thumbnailCache.set(key, capture);
	return capture;
};

/** Frees decoders for sources that are no longer on screen. */
export const releaseVideoThumbnails = (activeSrc: string | null) => {
	for (const [src, video] of decoders) {
		if (src === activeSrc) continue;
		video.removeAttribute("src");
		video.load();
		decoders.delete(src);
		decoderQueues.delete(src);
		for (const key of thumbnailCache.keys()) {
			if (key.startsWith(`${src}@`)) thumbnailCache.delete(key);
		}
	}
};
