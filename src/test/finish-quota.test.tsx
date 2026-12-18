/**
 * Regression: tapping Finish when localStorage is full (QuotaExceededError on
 * saving history) must still end the hike, trimming old raw GPS tracks to fit.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import ActiveHike from "@/components/ActiveHike";
import { BCMC_TRAIL } from "@/lib/trails";
import {
  createAttempt,
  loadActiveHike,
  loadAttempts,
  saveAttempts,
  saveFinishedAttempt,
  type HikeAttempt,
} from "@/lib/hike-store";

const KEY = "bcmc-hike-attempts";
const origSetItem = Storage.prototype.setItem;

/** Simulate a quota: writes to the history key larger than maxChars throw. */
function limitHistory(maxChars: number) {
  Storage.prototype.setItem = function (k: string, v: string) {
    if (k === KEY && v.length > maxChars) throw new DOMException("quota", "QuotaExceededError");
    return origSetItem.call(this, k, v);
  };
}

function withTrack(fixes: number): HikeAttempt {
  const a = createAttempt("bcmc");
  a.completed = true;
  a.totalTime = 3_600_000;
  a.gpsTrack = Array.from({ length: fixes }, (_, t) => ({
    t, lat: 49.37, lng: -123.09, acc: 5, alt: 1000, altAcc: 3, heading: null, speed: 1,
  }));
  return a;
}

afterEach(() => {
  Storage.prototype.setItem = origSetItem;
  localStorage.clear();
});

describe("saveFinishedAttempt", () => {
  it("drops raw GPS tracks oldest-first until the new hike fits", () => {
    const oldest = withTrack(200);
    const middle = withTrack(200);
    saveAttempts([middle, oldest]);
    const fresh = withTrack(200);
    const oneTrack = JSON.stringify(oldest.gpsTrack).length;
    // Room for everything except roughly one track.
    limitHistory(JSON.stringify([fresh, middle, oldest]).length - oneTrack / 2);

    const res = saveFinishedAttempt(fresh);
    expect(res).toEqual({ saved: true, tracksDropped: 1 });
    const [a, b, c] = loadAttempts();
    expect(a.id).toBe(fresh.id);
    expect(a.gpsTrack).toHaveLength(200);
    expect(b.gpsTrack).toHaveLength(200);
    expect(c.id).toBe(oldest.id);
    expect(c.gpsTrack).toBeUndefined();
    expect(c.totalTime).toBe(3_600_000);
  });

  it("reports failure when nothing is left to trim", () => {
    limitHistory(10);
    expect(saveFinishedAttempt(withTrack(5))).toEqual({ saved: false, tracksDropped: 1 });
  });
});

describe("Finish when storage is full", () => {
  it("still finishes the hike", () => {
    saveAttempts([withTrack(500)]);
    const onFinish = vi.fn();
    render(<ActiveHike onFinish={onFinish} trail={BCMC_TRAIL} />);
    fireEvent.click(screen.getByText("In Parking Lot"));
    fireEvent.click(screen.getByText("START"));

    // History is exactly at the limit, so the new hike only fits once a track is dropped.
    limitHistory(JSON.stringify(loadAttempts()).length);
    act(() => { fireEvent.click(screen.getByText("Finish")); });

    expect(onFinish).toHaveBeenCalledOnce();
    expect(loadActiveHike()).toBeNull();
    const saved = loadAttempts();
    expect(saved).toHaveLength(2);
    expect(saved[0].completed).toBe(true);
    expect(saved[1].gpsTrack).toBeUndefined();
  });
});
