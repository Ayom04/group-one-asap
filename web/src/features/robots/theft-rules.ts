/**
 * Theft rule engine. Pure: takes a snapshot of what we know about a robot and
 * returns which signals fired. THEFT needs two or more independent signals.
 * Being offline alone (lift, Wi-Fi dead spot) is never theft.
 */
export type RobotSnapshot = {
  lastSeenAt: number | null;      // ms epoch of last heartbeat over Wi-Fi/MQTT
  movingWithoutCommand: boolean;  // wheel odometry/IMU says moving, no active job
  lat: number | null;             // GSM/GPS tracker position
  lng: number | null;
  tamper: boolean;                // enclosure switch tripped
};

export type Geofence = { lat: number; lng: number; radiusM: number };

export type TheftSignal = "offline" | "motion_without_command" | "outside_zone" | "tamper";

export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function theftSignals(s: RobotSnapshot, fence: Geofence | null, now: number, offlineAfterMs: number): TheftSignal[] {
  const out: TheftSignal[] = [];
  if (s.lastSeenAt == null || now - s.lastSeenAt > offlineAfterMs) out.push("offline");
  if (s.movingWithoutCommand) out.push("motion_without_command");
  if (fence && s.lat != null && s.lng != null && distanceM(s.lat, s.lng, fence.lat, fence.lng) > fence.radiusM) {
    out.push("outside_zone");
  }
  if (s.tamper) out.push("tamper");
  return out;
}

export function isTheft(signals: TheftSignal[]): boolean {
  return signals.length >= 2;
}
