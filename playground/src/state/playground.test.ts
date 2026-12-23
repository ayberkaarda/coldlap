import { describe, expect, test, vi } from "vitest";
import { encodeTrack } from "../replay/share.ts";
import type { Track } from "../sim/track.ts";
import { lapWith, oval } from "../testing.ts";
import { Playground, type Sources } from "./playground.ts";

const track = oval();
const lap = lapWith(track, () => 10);
const site = {
  format: 1 as const,
  tracks: 200,
  stages: [0, 5, 9].map((decisions) => ({ file: `${String(decisions)}.onnx`, decisions, finished: 0 })),
  examples: ["a.bin", "b.bin"],
};

const ring = (part = 1) =>
  Float64Array.from({ length: 200 }, (_, i) => {
    const angle = ((2 * Math.PI * Math.floor(i / 2)) / 100) * part;
    return 30 * (i % 2 === 0 ? Math.cos(angle) : Math.sin(angle));
  });

function open(changes: Partial<Sources> = {}) {
  const drive = vi.fn((_policy: string, road: Track) => Promise.resolve(lapWith(road, () => 10)));
  const setAddress = vi.fn<(hash: string) => void>();
  const sources: Sources = {
    site: () => Promise.resolve(site),
    example: () => Promise.resolve({ track, recording: lap }),
    drive,
    setAddress,
    ...changes,
  };
  return { playground: new Playground(sources), drive, setAddress };
}

describe("the playground", () => {
  test("opens the first example and drives it with the newest policy only", async () => {
    const { playground, drive } = open();
    await playground.start("");
    await vi.waitFor(() => {
      expect(playground.state().lap).not.toBeNull();
    });
    expect(playground.state().road).toMatchObject({ kind: "example", example: 0 });
    expect(playground.state().road?.reference).toBe(lap);
    expect(drive.mock.calls.map(([policy]) => policy)).toEqual(["9.onnx"]);
  });

  test("opens the road of a link", async () => {
    const { playground } = open();
    await playground.start(encodeTrack(track));
    expect(playground.state()).toMatchObject({ badLink: false, road: { kind: "shared", reference: null } });
  });

  test("opens an example and says so if the link cannot be read", async () => {
    const { playground, setAddress } = open();
    await playground.start("not-a-road");
    expect(playground.state()).toMatchObject({ badLink: true, road: { kind: "example" } });
    expect(setAddress).toHaveBeenLastCalledWith("");
  });

  test("a drawn road drives exactly what its link holds", async () => {
    const { playground, setAddress, drive } = open();
    await playground.start("");
    expect(playground.submit(ring())).toBeNull();
    const [hash = ""] = setAddress.mock.lastCall ?? [];
    const other = open();
    await other.playground.start(hash);
    expect(other.drive.mock.lastCall?.[1].points).toEqual(drive.mock.lastCall?.[1].points);
  });

  test("keeps the open road if a stroke is refused", async () => {
    const { playground } = open();
    await playground.start("");
    const before = playground.state().road;
    const refusal = playground.submit(ring(0.5));
    expect(refusal?.reason).toBe("open");
    expect(refusal?.marks).toHaveLength(2);
    expect(playground.state().road).toBe(before);
  });

  test("ignores a lap that arrives after another road was opened", async () => {
    const waiting: ((value: typeof lap) => void)[] = [];
    const { playground } = open({
      drive: () => new Promise((resolve) => void waiting.push(resolve)),
    });
    await playground.start("");
    playground.submit(ring());
    waiting[0]?.(lap);
    await Promise.resolve();
    expect(playground.state().lap).toBeNull();
  });

  test("drives all stages in turn, and none twice", async () => {
    const { playground, drive } = open();
    await playground.start("");
    await vi.waitFor(() => {
      expect(playground.state().lap).not.toBeNull();
    });
    drive.mockClear();
    await playground.driveAttempts();
    await playground.driveAttempts();
    expect(drive.mock.calls.map(([policy]) => policy)).toEqual(["0.onnx", "5.onnx", "9.onnx"]);
    expect(playground.state().attempts.every((attempt) => attempt !== null)).toBe(true);
  });

  test("can go on after a failed download", async () => {
    let broken = true;
    const { playground } = open({
      drive: () => (broken ? Promise.reject(new Error("offline")) : Promise.resolve(lap)),
    });
    await playground.start("");
    await vi.waitFor(() => {
      expect(playground.state().failed).toBe(true);
    });
    broken = false;
    await playground.retry("");
    expect(playground.state()).toMatchObject({ failed: false, lap });
  });
});
