import { describe, expect, it } from "vitest";
import { isTheft, theftSignals, type RobotSnapshot } from "./theft-rules";

const fence = { lat: 6.4541, lng: 3.4346, radiusM: 150 };
const now = 1_000_000_000;
const OFFLINE = 5 * 60_000;
const healthy: RobotSnapshot = { lastSeenAt: now - 1000, movingWithoutCommand: false, lat: 6.4541, lng: 3.4346, tamper: false };

describe("theft rules", () => {
  it("healthy robot raises nothing", () => {
    expect(theftSignals(healthy, fence, now, OFFLINE)).toEqual([]);
  });

  it("offline alone (lift / Wi-Fi dead spot) is not theft", () => {
    const s = theftSignals({ ...healthy, lastSeenAt: now - OFFLINE - 1 }, fence, now, OFFLINE);
    expect(s).toEqual(["offline"]);
    expect(isTheft(s)).toBe(false);
  });

  it("offline for exactly the threshold is not yet offline", () => {
    expect(theftSignals({ ...healthy, lastSeenAt: now - OFFLINE }, fence, now, OFFLINE)).toEqual([]);
  });

  it("motion without a command alone is not theft", () => {
    expect(isTheft(theftSignals({ ...healthy, movingWithoutCommand: true }, fence, now, OFFLINE))).toBe(false);
  });

  it("motion without command + outside the geofence is theft", () => {
    const s = theftSignals({ ...healthy, movingWithoutCommand: true, lat: 6.4600, lng: 3.4400 }, fence, now, OFFLINE);
    expect(s).toEqual(["motion_without_command", "outside_zone"]);
    expect(isTheft(s)).toBe(true);
  });

  it("offline + tamper is theft", () => {
    expect(isTheft(theftSignals({ ...healthy, lastSeenAt: now - OFFLINE - 1, tamper: true }, fence, now, OFFLINE))).toBe(true);
  });

  it("no geofence configured never fires outside_zone", () => {
    expect(theftSignals({ ...healthy, lat: 0, lng: 0 }, null, now, OFFLINE)).toEqual([]);
  });
});
