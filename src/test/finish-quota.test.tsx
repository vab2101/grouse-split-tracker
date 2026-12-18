/**
 * Regression: tapping Finish when localStorage is full (QuotaExceededError on
 * saving the attempt history) must still end the hike. Currently it throws,
 * onFinish never runs and the timer keeps going — marked `it.fails` until fixed.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import ActiveHike from "@/components/ActiveHike";
import { BCMC_TRAIL } from "@/lib/trails";

describe("Finish when storage is full", () => {
  it.fails("still finishes the hike", () => {
    localStorage.clear();
    const onFinish = vi.fn();
    render(<ActiveHike onFinish={onFinish} trail={BCMC_TRAIL} />);
    fireEvent.click(screen.getByText("In Parking Lot"));
    fireEvent.click(screen.getByText("START"));

    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === "bcmc-hike-attempts") throw new DOMException("quota", "QuotaExceededError");
      return orig.call(this, k, v);
    };
    // React dev re-reports handler errors as window "error" events; keep them out of the run.
    const swallow = (e: ErrorEvent) => e.preventDefault();
    window.addEventListener("error", swallow);
    try {
      act(() => {
        try { fireEvent.click(screen.getByText("Finish")); } catch { /* surfaced via onFinish assertion */ }
      });
    } finally {
      Storage.prototype.setItem = orig;
      window.removeEventListener("error", swallow);
    }
    expect(onFinish).toHaveBeenCalled();
  });
});
