// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type React from "react";
import { startPointerDrag } from "./pointer-drag";

const pointer = (type: string, x: number, id = 1) => {
	const event = new MouseEvent(type, { clientX: x, bubbles: true });
	Object.defineProperty(event, "pointerId", { value: id });
	return event;
};
const begin = () => {
	const onEnd = vi.fn();
	const onCancel = vi.fn();
	const onMove = vi.fn();
	startPointerDrag(
		pointer("pointerdown", 10) as unknown as React.PointerEvent,
		{ onEnd, onCancel, onMove },
	);
	return { onEnd, onCancel, onMove };
};
describe("timeline gesture transactions", () => {
	it.each(["pointercancel", "blur", "Escape"])(
		"rolls back a moved gesture on %s",
		(reason) => {
			const handlers = begin();
			window.dispatchEvent(pointer("pointermove", 30));
			window.dispatchEvent(
				reason === "Escape"
					? new KeyboardEvent("keydown", { key: "Escape" })
					: reason === "blur"
						? new Event("blur")
						: pointer(reason, 30),
			);
			window.dispatchEvent(pointer("pointerup", 30));
			expect(handlers.onCancel).toHaveBeenCalledTimes(1);
			expect(handlers.onEnd).not.toHaveBeenCalled();
		},
	);
	it("ignores other pointers and commits once on release", () => {
		const h = begin();
		window.dispatchEvent(pointer("pointermove", 30, 2));
		expect(h.onMove).not.toHaveBeenCalled();
		window.dispatchEvent(pointer("pointermove", 30));
		window.dispatchEvent(pointer("pointerup", 40));
		window.dispatchEvent(pointer("pointerup", 40));
		expect(h.onEnd).toHaveBeenCalledTimes(1);
		expect(h.onEnd.mock.calls[0].slice(0, 2)).toEqual([30, true]);
	});
});
