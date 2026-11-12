import { getVideoThumbnail } from "@/lib/video-thumbnails";
import { memo, useEffect, useMemo, useState } from "react";

interface ClipFilmstripProps {
	src: string;
	trimStartMs: number;
	durationMs: number;
	widthPx: number;
	heightPx: number;
}

const TILE_ASPECT = 16 / 9;
const MAX_TILES = 48;
// coarse time buckets let zoom changes reuse already captured frames
const TIME_BUCKET_SEC = 0.5;

function ClipFilmstrip({
	src,
	trimStartMs,
	durationMs,
	widthPx,
	heightPx,
}: ClipFilmstripProps) {
	const tileWidth = heightPx * TILE_ASPECT;
	const tileCount = Math.min(
		MAX_TILES,
		Math.max(1, Math.ceil(widthPx / tileWidth)),
	);

	const tileTimes = useMemo(() => {
		const msPerPx = durationMs / Math.max(1, widthPx);
		return Array.from({ length: tileCount }, (_, index) => {
			const centerMs = trimStartMs + (index + 0.5) * tileWidth * msPerPx;
			const sec = Math.min(centerMs, trimStartMs + durationMs - 1) / 1000;
			return Math.round(sec / TIME_BUCKET_SEC) * TIME_BUCKET_SEC;
		});
	}, [tileCount, tileWidth, trimStartMs, durationMs, widthPx]);

	const [frames, setFrames] = useState<Record<string, string>>({});

	useEffect(() => {
		let active = true;
		for (const time of new Set(tileTimes)) {
			getVideoThumbnail(src, time).then((url) => {
				if (!active || !url) return;
				setFrames((prev) =>
					prev[`${src}@${time}`] ? prev : { ...prev, [`${src}@${time}`]: url },
				);
			});
		}
		return () => {
			active = false;
		};
	}, [src, tileTimes]);

	return (
		<div className="pointer-events-none absolute inset-0 flex overflow-hidden">
			{tileTimes.map((time, index) => {
				const url = frames[`${src}@${time}`];
				return (
					<div
						key={index}
						className="h-full shrink-0 border-r border-black/20 bg-black/30"
						style={{ width: tileWidth }}
					>
						{url && (
							<img
								src={url}
								alt=""
								draggable={false}
								className="h-full w-full object-cover"
							/>
						)}
					</div>
				);
			})}
		</div>
	);
}

export default memo(ClipFilmstrip);
