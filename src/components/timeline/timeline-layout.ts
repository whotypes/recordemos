export const LANE_HEADER_WIDTH = 76;
export const RULER_HEIGHT = 26;
export const VIDEO_LANE_HEIGHT = 60;
export const OVERLAY_LANE_HEIGHT = 40;
export const LANE_GAP = 6;
/** Empty space after the content so the last clip's end handle stays grabbable. */
export const END_GUTTER_PX = 96;
export const MAX_PIXELS_PER_SECOND = 600;
export const FRAME_STEP_MS = 1000 / 30;

export const msToPx = (ms: number, pixelsPerSecond: number) =>
	(ms / 1000) * pixelsPerSecond;

export const pxToMs = (px: number, pixelsPerSecond: number) =>
	(px / pixelsPerSecond) * 1000;

const TICK_STEPS: ReadonlyArray<{ majorSec: number; divisions: number }> = [
	{ majorSec: 0.1, divisions: 2 },
	{ majorSec: 0.25, divisions: 5 },
	{ majorSec: 0.5, divisions: 5 },
	{ majorSec: 1, divisions: 4 },
	{ majorSec: 2, divisions: 4 },
	{ majorSec: 5, divisions: 5 },
	{ majorSec: 10, divisions: 5 },
	{ majorSec: 15, divisions: 3 },
	{ majorSec: 30, divisions: 6 },
	{ majorSec: 60, divisions: 4 },
	{ majorSec: 120, divisions: 4 },
	{ majorSec: 300, divisions: 5 },
	{ majorSec: 600, divisions: 4 },
];

const MIN_LABEL_SPACING_PX = 72;

export const getTickStep = (pixelsPerSecond: number) =>
	TICK_STEPS.find(
		(step) => step.majorSec * pixelsPerSecond >= MIN_LABEL_SPACING_PX,
	) ?? TICK_STEPS[TICK_STEPS.length - 1];

export const formatRulerLabel = (seconds: number, majorSec: number) => {
	if (majorSec < 1) return `${seconds.toFixed(majorSec === 0.25 ? 2 : 1)}s`;
	if (seconds < 60) return `${Math.round(seconds)}s`;
	const mins = Math.floor(seconds / 60);
	const secs = Math.round(seconds % 60);
	return `${mins}:${String(secs).padStart(2, "0")}`;
};
