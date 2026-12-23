import type { Pose } from "../replay/pose.ts";
import { RAY_DEGREES, RAY_RANGE } from "../sim/car.ts";
import { VEHICLE } from "../sim/vehicle.ts";
import { fill } from "../words/format.ts";
import { useWords } from "./words.ts";

interface Props {
  /** The pose in the axes of the track, where positive steering is to the left. */
  readonly pose: Pose;
  readonly distances: ArrayLike<number>;
  readonly className: string;
}

/** Below these values the car goes straight, or the foot is off both pedals. */
const STRAIGHT = 0.5;
const FREE = 0.02;

/** What the car measures at this moment, and what the policy decided from it. */
export function SensorPanel({ pose, distances, className }: Props) {
  const { text, number } = useWords();
  const distance = (degrees: (typeof RAY_DEGREES)[number]) => {
    const metres = distances[RAY_DEGREES.indexOf(degrees)] ?? 0;
    return metres >= RAY_RANGE
      ? fill(text.outOfRange, { metres: number(RAY_RANGE) })
      : fill(text.metres, { metres: number(metres, 1) });
  };
  const degrees = (pose.steer * 180) / Math.PI;
  const steering = fill(
    Math.abs(degrees) < STRAIGHT ? text.steerStraight : degrees > 0 ? text.steerLeft : text.steerRight,
    { degrees: number(Math.abs(degrees)) },
  );
  const share = number(Math.abs(pose.pedal) * 100);
  const pedal = fill(
    Math.abs(pose.pedal) < FREE
      ? text.pedalFree
      : pose.pedal > 0
        ? text.throttleShare
        : text.brakeShare,
    { share },
  );
  return (
    <dl
      aria-label={text.measured}
      className={`sheet grid grid-cols-2 gap-x-5 gap-y-1.5 bg-salt text-[14px]/[18px] tabular-nums ${className}`}
    >
      <Row name={text.roomAhead} value={distance(0)} wide />
      <Row name={text.roomLeft} value={distance(90)} />
      <Row name={text.roomRight} value={distance(-90)} />
      <Row name={text.steering} value={steering}>
        <Bar part={-pose.steer / VEHICLE.MAX_STEER} />
      </Row>
      <Row name={text.pedal} value={pedal}>
        <Bar part={pose.pedal} />
      </Row>
    </dl>
  );
}

interface RowProps {
  readonly name: string;
  readonly value: string;
  readonly wide?: boolean;
  readonly children?: React.ReactNode;
}

function Row({ name, value, wide = false, children }: RowProps) {
  return (
    <div className={wide ? "col-span-2" : ""}>
      <div className="flex flex-wrap justify-between gap-x-2">
        <dt>{name}</dt>
        <dd className="font-bold">{value}</dd>
      </div>
      {children}
    </div>
  );
}

/** A value between -1 and 1 as a bar that grows from the middle. */
function Bar({ part }: { readonly part: number }) {
  const size = Math.min(1, Math.abs(part)) * 50;
  return (
    <div aria-hidden="true" className="relative mt-1 h-1.5 bg-[#dfe5e6]">
      <div
        className="absolute h-full bg-car"
        style={{ left: `${String(part < 0 ? 50 - size : 50)}%`, width: `${String(size)}%` }}
      />
      <div className="absolute -top-0.5 left-1/2 h-2.5 w-0.5 -translate-x-1/2 bg-ink" />
    </div>
  );
}
