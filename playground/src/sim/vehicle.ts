/** The car: a kinematic bicycle with a friction circle. Port of `sim/vehicle.py`. */

export const VEHICLE = {
  TIME_STEP: 0.025,
  WHEELBASE: 1.3,
  HALF_WIDTH: 0.6,
  MAX_STEER: 0.5,
  STEER_RATE: 2.6,
  GRIP: 11,
  MAX_DRIVE: 5.5,
  MAX_POWER: 62,
  MAX_BRAKE: 9,
  DRAG: 0.0025,
  ROLLING: 0.15,
  SCRUB: 2.5,
} as const;

export interface VehicleState {
  x: number;
  y: number;
  heading: number;
  speed: number;
  steer: number;
  /** 0 while the tyres hold, up to 1 for twice the lateral acceleration they can give. */
  slip: number;
}

const V = VEHICLE;
const TURN = 2 * Math.PI;
const clamp = (value: number) => Math.min(1, Math.max(-1, value));

/** Advances the car by one time step. `steering` and `pedal` lie between -1 and 1. */
export function stepVehicle(state: VehicleState, steering: number, pedal: number): void {
  steering = clamp(steering);
  pedal = clamp(pedal);
  const dt = V.TIME_STEP;
  const { speed } = state;

  const most = V.STEER_RATE * dt;
  state.steer += Math.min(most, Math.max(-most, steering * V.MAX_STEER - state.steer));

  const tyres =
    pedal > 0
      ? pedal * Math.min(V.MAX_DRIVE, V.MAX_POWER / Math.max(speed, 0.1))
      : pedal * V.MAX_BRAKE;

  let turning = Math.tan(state.steer) / V.WHEELBASE;
  const wanted = speed * speed * Math.abs(turning);
  const available = Math.sqrt(V.GRIP * V.GRIP - tyres * tyres);
  state.slip = 0;
  if (wanted > available) {
    turning *= available / wanted;
    state.slip = Math.min(1, wanted / available - 1);
  }

  const acceleration = tyres - V.DRAG * speed * speed - V.ROLLING - V.SCRUB * state.slip;
  const after = Math.max(0, speed + acceleration * dt);
  const middle = 0.5 * (speed + after);
  const turned = middle * turning * dt;
  const direction = state.heading + 0.5 * turned;
  state.x += middle * Math.cos(direction) * dt;
  state.y += middle * Math.sin(direction) * dt;
  const heading = state.heading + turned + Math.PI;
  state.heading = heading - TURN * Math.floor(heading / TURN) - Math.PI;
  state.speed = after;
}
