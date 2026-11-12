"use client";

import { BrowserFrame } from "@/components/browser-frame";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import {
	Dropzone,
	DropZoneArea,
	DropzoneMessage,
	DropzoneTrigger,
	InfiniteProgress,
	useDropzone,
} from "@/components/ui/dropzone";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@/components/ui/empty";
import { useCompositionStore } from "@/lib/composition-store";
import { DEFAULT_UNSPLASH_PHOTO_URLS } from "@/lib/constants";
import { useFrameOptionsStore } from "@/lib/frame-options-store";
import { useRecordingIngest } from "@/lib/hooks/use-recording-ingest";
import { useScreenRecorder } from "@/lib/hooks/use-screen-recorder";
import { useVideoUpload } from "@/lib/hooks/use-video-upload";
import { isValidDuration } from "@/lib/video-metadata";
import { useTimelineDurationStore } from "@/lib/timeline-duration-store";
import { cn } from "@/lib/utils";
import { previewStageBackgroundStyle } from "@/lib/background-preview-style";
import { useVideoOptionsStore } from "@/lib/video-options-store";
import {
	setClearFileStatusesRef,
	useVideoPlayerStore,
} from "@/lib/video-player-store";
import { gradients } from "@/presets/gradients";
import { CloudUploadIcon, Monitor } from "lucide-react";
import type { Id } from "convex/_generated/dataModel";
import { useShallow } from "zustand/react/shallow";
import type React from "react";
import { memo, useCallback, useEffect, useMemo } from "react";

interface PreviewCanvasProps {
	videoRef: React.RefObject<HTMLVideoElement | null>;
	projectId?: Id<"projects">;
}

const getAspectRatioDimensions = (ratio: string) => {
	const ratios: Record<string, string> = {
		"16:9": "aspect-video",
		"9:16": "aspect-[9/16]",
		"1:1": "aspect-square",
		"4:3": "aspect-[4/3]",
		Custom: "aspect-video",
	};
	return ratios[ratio] || "aspect-video";
};

function PreviewCanvas({ videoRef, projectId }: PreviewCanvasProps) {
	const { theme } = useTheme();
	const {
		backgroundColor,
		backgroundType,
		gradientAngle,
		imageBackground,
		aspectRatio,
		zoomLevel,
		scale,
		translateX,
		translateY,
		perspective,
		rotateX,
		rotateY,
		rotateZ,
		setBackgroundColor,
		setBackgroundType,
		setImageBackground,
	} = useVideoOptionsStore();
	// use selectors for proper reactivity - subscribe to specific state slices
	const videoSrc = useVideoPlayerStore((state) => state.videoSrc);
	const setVideoDuration = useVideoPlayerStore(
		(state) => state.setVideoDuration,
	);
	const muted = useVideoPlayerStore((state) => state.muted);
	const isUploading = useVideoPlayerStore((state) => state.isUploading);
	const uploadProgress = useVideoPlayerStore((state) => state.uploadProgress);
	const uploadStatus = useVideoPlayerStore((state) => state.uploadStatus);

	// use store videoSrc directly - it's the source of truth
	const effectiveVideoSrc = videoSrc;
	const { selectedFrame, frameRoundness, arcDarkMode, frameHeight } =
		useFrameOptionsStore();
	const activeVideoBlock = useCompositionStore(
		useShallow((state) => {
			const block = state.activeVideoBlock;
			return block
				? {
						...block.transforms,
						cropX: block.cropRect?.x,
						cropY: block.cropRect?.y,
						cropWidth: block.cropRect?.width,
						cropHeight: block.cropRect?.height,
					}
				: null;
		}),
	);
	const { uploadVideoFile } = useVideoUpload(projectId);
	const { startScreenRecord, stopScreenRecord, isRecording } =
		useScreenRecorder();
	const { isIngestingRecording } = useRecordingIngest(projectId);

	// React to theme changes and update background accordingly
	useEffect(() => {
		if (typeof window === "undefined") return;

		// Determine if we're in dark mode based on the actual theme state
		const isDark =
			theme === "dark" ||
			(theme === "system" &&
				window.matchMedia("(prefers-color-scheme: dark)").matches);

		// Only update if user hasn't manually changed the background
		// we check if current background matches the default for the opposite theme
		const isDefaultLightBg =
			backgroundColor === gradients[1].gradient &&
			backgroundType === "gradient";
		const isDefaultDarkBg =
			backgroundType === "image" &&
			imageBackground === DEFAULT_UNSPLASH_PHOTO_URLS.regular;

		if (isDark && isDefaultLightBg) {
			// Switching to dark mode
			setBackgroundType("image");
			setImageBackground(DEFAULT_UNSPLASH_PHOTO_URLS.regular);
			setBackgroundColor("hsl(240 10% 3.9%)");
		} else if (!isDark && isDefaultDarkBg) {
			// Switching to light mode
			setBackgroundType("gradient");
			setBackgroundColor(gradients[1].gradient);
			setImageBackground(null);
		}
	}, [
		theme,
		backgroundColor,
		backgroundType,
		imageBackground,
		setBackgroundColor,
		setBackgroundType,
		setImageBackground,
	]);

	// Stage background from store only (concrete angles — no :root CSS variable tricks)
	const displayBackground = useMemo(
		() =>
			previewStageBackgroundStyle({
				backgroundType,
				backgroundColor,
				gradientAngle,
				imageBackground,
			}),
		[backgroundType, backgroundColor, gradientAngle, imageBackground],
	);

	const dropzone = useDropzone({
		onDropFile: useCallback(
			async (file: File) => {
				if (!file.type.startsWith("video/")) {
					return {
						status: "error",
						error: "Please select a video file",
					};
				}

				try {
					const { blobUrl } = await uploadVideoFile(file, { projectId });
					return {
						status: "success",
						result: blobUrl,
					};
				} catch {
					return {
						status: "error",
						error: "Failed to process video",
					};
				}
			},
			[uploadVideoFile, projectId],
		),
		validation: {
			accept: {
				"video/*": [".mp4", ".webm", ".mov", ".avi", ".mkv"],
			},
			maxSize: 500 * 1024 * 1024,
			maxFiles: 1,
		},
	});

	setClearFileStatusesRef(dropzone.clearFileStatuses);

	// Apply transforms from the active video block (memoized to prevent recalculation)
	const videoTransforms = useMemo(() => {
		if (!activeVideoBlock) return {};

		return {
			transform: `scale(${activeVideoBlock.scale}) translateX(${activeVideoBlock.x}px) translateY(${activeVideoBlock.y}px) rotateZ(${activeVideoBlock.rotation}deg)`,
			opacity: activeVideoBlock.opacity,
			willChange: "transform",
			backfaceVisibility: "hidden" as const,
			perspective: 1000,
			transformStyle: "preserve-3d" as const,
		};
	}, [activeVideoBlock]);

	// Memoize border radius calculations to avoid recalculating on every render
	const borderRadiusStyles = useMemo(() => {
		const isNoneArcOrShadow =
			selectedFrame === "None" ||
			selectedFrame === "Arc" ||
			selectedFrame === "Shadow";
		const isArc = selectedFrame === "Arc";

		const topRadius = isNoneArcOrShadow
			? isArc
				? `calc(${frameRoundness}rem - 9px)`
				: `${frameRoundness}rem`
			: "0";

		const bottomRadius = isArc
			? `calc(${frameRoundness}rem - 9px)`
			: `${frameRoundness}rem`;

		return {
			borderTopLeftRadius: topRadius,
			borderTopRightRadius: topRadius,
			borderBottomLeftRadius: bottomRadius,
			borderBottomRightRadius: bottomRadius,
		};
	}, [selectedFrame, frameRoundness]);

	return (
		<div className="w-full h-full flex items-center justify-center">
			{/* Canvas Background */}
			<div
				data-export-preview-outer
				className={cn(
					"rounded-lg transition-colors duration-300 flex items-center justify-center shadow-lg max-w-4xl w-full h-full",
					getAspectRatioDimensions(aspectRatio),
				)}
				style={displayBackground}
			>
				{/* Video Container */}
				<div
					data-export-preview-inner
					className={`${getAspectRatioDimensions(aspectRatio)} max-w-2xl rounded-lg relative group transition-transform duration-150`}
					style={{
						transform: `scale(${zoomLevel / 100})`,
						transformOrigin: "center",
					}}
				>
					{/* Frame Container - gets frame-specific styling */}
					<div
						className={cn(
							"flex flex-col h-full relative",
							selectedFrame !== "Shadow" && "overflow-hidden",
						)}
						style={{
							transformStyle: "preserve-3d",
							transformOrigin: "50% 50%",
							transform:
								"perspective(" +
								perspective +
								"px) translate(" +
								translateX +
								"px, " +
								translateY +
								"px) scale(" +
								scale +
								") rotateX(" +
								rotateX +
								"deg) rotateY(" +
								rotateY +
								"deg) rotateZ(" +
								rotateZ +
								"deg)",
							borderTopLeftRadius:
								selectedFrame === "None" ||
								selectedFrame === "Arc" ||
								selectedFrame === "Shadow"
									? frameRoundness + "rem"
									: "0",
							borderTopRightRadius:
								selectedFrame === "None" ||
								selectedFrame === "Arc" ||
								selectedFrame === "Shadow"
									? frameRoundness + "rem"
									: "0",
							borderBottomLeftRadius: frameRoundness + "rem",
							borderBottomRightRadius: frameRoundness + "rem",
							boxShadow:
								selectedFrame === "Shadow"
									? "0px 18px 88px -4px rgba(0,0,0,0.5), 0px 8px 28px -6px rgba(0,0,0,0.5), 11px 11px rgba(0,0,0,0.8)"
									: "none",
							padding:
								selectedFrame === "Arc"
									? frameHeight === "small"
										? "8px"
										: frameHeight === "medium"
											? "11px"
											: "13px"
									: "0",
							backgroundColor:
								selectedFrame === "Arc"
									? arcDarkMode
										? "#00000050"
										: "#ffffff50"
									: selectedFrame === "Shadow"
										? "rgba(0,0,0,0.8)"
										: selectedFrame === "None"
											? "transparent"
											: "rgba(0,0,0,0.2)",
							border:
								selectedFrame === "Arc"
									? arcDarkMode
										? "1px solid #00000020"
										: "1px solid #ffffff60"
									: "none",
						}}
					>
						{/* Browser Frame */}
						{selectedFrame !== "None" &&
							selectedFrame !== "Arc" &&
							selectedFrame !== "Shadow" && (
								<BrowserFrame
									frame={selectedFrame}
									roundness={frameRoundness}
								/>
							)}

						{/* Upload Progress Overlay */}
						{isUploading && effectiveVideoSrc && (
							<div
								className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/70 backdrop-blur-sm"
								style={borderRadiusStyles}
							>
								<div className="flex flex-col items-center gap-4 p-8 w-full max-w-sm">
									<div className="w-12 h-12 rounded-full border-4 border-primary border-t-transparent animate-spin" />
									<div className="text-center space-y-2 w-full">
										<p className="text-white font-medium text-lg">
											{uploadStatus || "Uploading..."}
										</p>
										<div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
											<div
												className="bg-primary h-full transition-all duration-300 ease-out rounded-full"
												style={{ width: `${uploadProgress}%` }}
											/>
										</div>
										<p className="text-white/70 text-sm">{uploadProgress}%</p>
									</div>
								</div>
							</div>
						)}

						{effectiveVideoSrc ? (
							<div
								data-export-preview-video-plane
								className="w-full h-full overflow-hidden"
								style={
									activeVideoBlock?.cropX !== undefined
										? {
												clipPath: `inset(${activeVideoBlock.cropY ?? 0}% ${100 - activeVideoBlock.cropX - (activeVideoBlock.cropWidth ?? 100)}% ${100 - (activeVideoBlock.cropY ?? 0) - (activeVideoBlock.cropHeight ?? 100)}% ${activeVideoBlock.cropX}%)`,
												...borderRadiusStyles,
											}
										: borderRadiusStyles
								}
							>
								<div
									className="w-full h-full"
									style={{
										...videoTransforms,
										opacity: activeVideoBlock ? 1 : 0,
									}}
								>
									<video
										ref={videoRef}
										src={effectiveVideoSrc || undefined}
										className="w-full h-full object-contain"
										style={borderRadiusStyles}
										loop={false}
										muted={muted}
										playsInline
										preload="auto"
										disablePictureInPicture
										onLoadedMetadata={(e) => {
											const video = e.currentTarget;
											if (!isValidDuration(video.duration)) {
												return;
											}
											setVideoDuration(video.duration);
											useTimelineDurationStore
												.getState()
												.setVideoDuration(video.duration);
										}}
									/>
								</div>
							</div>
						) : isRecording ? (
							<div
								className="flex h-full w-full flex-col items-center justify-center gap-4 border-2 border-dashed border-destructive/30 bg-destructive/5 p-10 text-center"
								style={borderRadiusStyles}
							>
								<span className="relative flex size-3">
									<span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />
									<span className="relative inline-flex size-3 rounded-full bg-red-500" />
								</span>
								<p className="text-base font-medium text-foreground">
									Recording screen…
								</p>
								<p className="text-sm text-muted-foreground">
									Stop from the browser share bar or below when you&apos;re
									done.
								</p>
								<Button
									type="button"
									variant="destructive"
									size="sm"
									onClick={stopScreenRecord}
									aria-label="Stop recording"
								>
									Stop recording
								</Button>
							</div>
						) : isIngestingRecording ? (
							<div
								className="flex h-full w-full flex-col items-center justify-center gap-3 border-2 border-dashed border-primary/30 bg-primary/5 p-10 text-center"
								style={borderRadiusStyles}
							>
								<div className="size-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
								<p className="text-base font-medium text-foreground">
									Processing recording…
								</p>
							</div>
						) : (
							<Dropzone {...dropzone}>
								<div className="h-full w-full">
									<DropZoneArea
										className="h-full w-full border-2 border-dashed transition-all duration-200 bg-transparent rounded-none group/dropzone
                        border-foreground/5 hover:border-foreground/30
                        hover:bg-foreground/2 dark:hover:bg-foreground/3"
										style={borderRadiusStyles}
									>
										<Empty className="h-full w-full min-w-0 border-0 p-8 md:p-10">
											<EmptyHeader>
												<EmptyMedia
													variant="icon"
													className="size-14 rounded-full bg-foreground/10 [&_svg:not([class*='size-'])]:size-7"
												>
													<Monitor className="text-foreground/50" />
												</EmptyMedia>
												<EmptyTitle className="text-base text-foreground/80 dark:text-foreground/90">
													Record your screen
												</EmptyTitle>
												<EmptyDescription>
													Or drop a video file here — MP4, WebM, MOV, AVI, MKV
													(max 500MB)
												</EmptyDescription>
											</EmptyHeader>
											<EmptyContent>
												<div className="flex w-full flex-col items-stretch gap-2 sm:flex-row sm:justify-center">
													<Button
														type="button"
														size="sm"
														onClick={(e) => {
															e.stopPropagation();
															void startScreenRecord();
														}}
														aria-label="Record screen"
													>
														Record screen
													</Button>
													<DropzoneTrigger
														className={cn(
															"inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border border-input bg-background px-3 py-2 text-sm font-medium ring-offset-background transition-colors hover:bg-accent hover:text-accent-foreground",
														)}
														aria-label="Upload video"
														onClick={(e) => e.stopPropagation()}
													>
														<span className="inline-flex items-center gap-1.5">
															<CloudUploadIcon className="size-3.5" />
															Upload video
														</span>
													</DropzoneTrigger>
												</div>
												{dropzone.fileStatuses.length > 0 && (
													<div className="mt-2 w-full max-w-md">
														{dropzone.fileStatuses.map((file) => (
															<div
																key={file.id}
																className="flex flex-col gap-2"
															>
																<div className="flex items-center justify-between text-sm">
																	<span className="mr-2 flex-1 truncate text-foreground/60 dark:text-foreground/70">
																		{file.fileName}
																	</span>
																	<span className="text-xs text-foreground/50 dark:text-foreground/60">
																		{(file.file.size / (1024 * 1024)).toFixed(
																			2,
																		)}{" "}
																		MB
																	</span>
																</div>
																<InfiniteProgress status={file.status} />
															</div>
														))}
													</div>
												)}
											</EmptyContent>
										</Empty>
									</DropZoneArea>
									<DropzoneMessage className="absolute bottom-4 left-1/2 -translate-x-1/2" />
								</div>
							</Dropzone>
						)}
					</div>
				</div>
			</div>
		</div>
	);
}

export default memo(PreviewCanvas);
