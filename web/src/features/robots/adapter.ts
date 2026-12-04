/**
 * How the platform talks to whoever carries a request. The dashboard and
 * workers depend on this interface only.
 *   HumanRunnerAdapter     — a staff member walks it up (no-op transport)
 *   SimulatedRobotAdapter  — scripts/robot-sim.ts (current demo)
 *   MqttRobotAdapter       — real robot over MQTT/TLS (next phase)
 */
export interface RobotAdapter {
  dispatch(requestId: string, roomId: string): Promise<void>;
  cancel(): Promise<void>;
  getStatus(): Promise<{ status: string; battery: number | null }>;
  openCompartment(pin: string): Promise<boolean>;
  lock(): Promise<void>;
}
