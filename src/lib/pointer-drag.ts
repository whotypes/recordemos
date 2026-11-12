import type React from "react";

const DRAG_THRESHOLD_PX = 3;

interface PointerDragHandlers {
	/** Horizontal distance from the pointerdown position, once past the threshold. */
	onMove?: (dxPx: number, event: PointerEvent) => void;
	/** `moved` is false for a plain click. */
	onEnd?: (dxPx: number, moved: boolean, event: PointerEvent) => void;
	/** Pointer cancelled or Escape pressed mid-drag. */
	onCancel?: () => void;
}

/** Tracks one pointer gesture so drags survive leaving the element. */
export const startPointerDrag = (
	event: React.PointerEvent,
	{ onMove, onEnd, onCancel }: PointerDragHandlers,
) => {
	event.preventDefault();
	const startX = event.clientX;
	const pointerId = event.pointerId;
	const captureTarget = document.documentElement;
	try {
		captureTarget.setPointerCapture(pointerId);
	} catch {
		// window listeners still track the gesture if capture is rejected
	}

	let moved = false;
	let finished = false;

	const handleMove = (e: PointerEvent) => {
		if (finished || e.pointerId !== pointerId) return;
		const dx = e.clientX - startX;
		if (!moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
		moved = true;
		onMove?.(dx, e);
	};
	const finish = (fn: () => void) => {
		if (finished) return;
		finished = true;
		cleanup();
		fn();
	};
	const handleUp = (e: PointerEvent) => {
		if (e.pointerId !== pointerId) return;
		finish(() => onEnd?.(e.clientX - startX, moved, e));
	};
	// Cancellation must never persist a partially completed edit.
	const handleCancel = (e: PointerEvent) => {
		if (e.pointerId !== pointerId) return;
		finish(() => onCancel?.());
	};
	const handleBlur = () => finish(() => onCancel?.());
	const handleKeyDown = (e: KeyboardEvent) => {
		if (e.key !== "Escape") return;
		e.preventDefault();
		e.stopPropagation();
		finish(() => onCancel?.());
	};
	const cleanup = () => {
		window.removeEventListener("pointermove", handleMove);
		window.removeEventListener("pointerup", handleUp);
		window.removeEventListener("pointercancel", handleCancel);
		window.removeEventListener("blur", handleBlur);
		window.removeEventListener("keydown", handleKeyDown, true);
		if (captureTarget.hasPointerCapture?.(pointerId)) {
			try {
				captureTarget.releasePointerCapture(pointerId);
			} catch {
				// the pointer was already released
			}
		}
	};

	window.addEventListener("pointermove", handleMove);
	window.addEventListener("pointerup", handleUp);
	window.addEventListener("pointercancel", handleCancel);
	window.addEventListener("blur", handleBlur);
	window.addEventListener("keydown", handleKeyDown, true);
};
