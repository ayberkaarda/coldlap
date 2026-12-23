import { describe, expect, test, vi } from "vitest";
import { lapWith, oval } from "../testing.ts";
import { Camera, polygon, type Spot } from "./camera.ts";
import { Clock } from "./clock.ts";
import { SHADOW_X, SHADOW_Y } from "./frame.ts";
import { kartFaces } from "./kart-mesh.ts";
import { shadowOutlines } from "./kart-shadow.ts";
import { RecordedLap } from "./lap.ts";
import { mapScale, rideLayout, scaleFor } from "./layout.ts";
import { boundsOf, centred, liftPose, placePose, toScene, toTrack } from "./placement.ts";
import { FLAG_HIGH } from "./props.ts";
import { SceneRoad } from "./road.ts";
import { placeSigns, type SignRoom } from "./signs.ts";

describe("camera", () => {
  const camera = new Camera().place(0, 0, 2, 0, 0).lens(100, 200, 150);

  test("sees a point straight ahead in the middle and nearer ones lower", () => {
    expect(camera.project(10, 0, 2)).toEqual([200, 150, 10]);
    expect(camera.project(10, 0, 0)[1]).toBeCloseTo(170);
    expect(camera.project(5, 0, 0)[1]).toBeCloseTo(190);
    expect(camera.groundRow(10)).toBeCloseTo(170);
    expect(camera.horizon).toBe(150);
  });

  test("has y down in the scene on its right", () => {
    expect(camera.project(10, 1, 2)[0]).toBeCloseTo(210);
    expect(camera.aside(10, 1)).toBeCloseTo(1);
  });

  test("is a plain map when it looks straight down", () => {
    const above = new Camera().place(0, 0, 100, -Math.PI / 2, Math.PI / 2).lens(200, 0, 0);
    const [x, y] = above.project(3, 4, 0);
    expect(x).toBeCloseTo(6);
    expect(y).toBeCloseTo(8);
  });

  test("cuts a polygon that reaches behind it", () => {
    const pen = { moveTo: vi.fn(), lineTo: vi.fn() };
    const road: Spot[] = [
      [-5, -1, 0],
      [20, -1, 0],
      [20, 1, 0],
      [-5, 1, 0],
    ];
    polygon(pen, camera, road);
    const places = [...pen.moveTo.mock.calls, ...pen.lineTo.mock.calls].flat() as number[];
    expect(places.every((value) => Number.isFinite(value) && Math.abs(value) < 1e4)).toBe(true);
    pen.moveTo.mockClear();
    polygon(pen, camera, road.map(([x, y, z]): Spot => [x - 30, y, z]));
    expect(pen.moveTo).not.toHaveBeenCalled();
  });
});

describe("placement", () => {
  const track = oval();

  test("centres a road and turns its long side with the screen", () => {
    for (const wide of [true, false]) {
      const { bounds } = new SceneRoad(track, centred(track, wide));
      const width = bounds.right - bounds.left;
      const height = bounds.bottom - bounds.top;
      expect(width > height).toBe(wide);
      expect(bounds.left + bounds.right).toBeCloseTo(0, 5);
      expect(bounds.top + bounds.bottom).toBeCloseTo(0, 5);
    }
  });

  test("goes there and back", () => {
    const place = { turn: Math.PI / 2, x: 3, y: -7 };
    const [x, y] = toTrack(place, ...toScene(place, 12, 5));
    expect([x, y]).toEqual([expect.closeTo(12), expect.closeTo(5)]);
    const pose = { x: 1, y: 2, heading: 0.4, speed: 9, steer: 0.1, pedal: 1, slip: 0, progress: 4 };
    const back = liftPose(place, placePose(place, pose));
    expect(back).toMatchObject({ x: expect.closeTo(1) as number, y: expect.closeTo(2) as number });
    expect([back.heading, back.steer]).toEqual([expect.closeTo(0.4), 0.1]);
  });

  test("the map shows a whole road, and never more than its usual ground without need", () => {
    const small = boundsOf([-10, -10, 10, 10]);
    expect(scaleFor(1440, 900, small)).toBe(mapScale(1440, 900));
    const large = { left: -200, right: 200, top: -30, bottom: 30 };
    expect(400 * scaleFor(1440, 900, large)).toBeLessThan(1440);
  });

  test("the car stays above the panel on a phone", () => {
    const { focal, centreY } = rideLayout("tall", 360, 640, 290);
    expect(centreY + 0.165 * focal).toBeLessThan(640 - 290);
  });

  test("the horizon lies below the text in a low window", () => {
    for (const height of [390, 430, 582, 900]) {
      const { focal, centreY, pitch } = rideLayout("wide", 1200, height);
      expect(centreY - focal * Math.tan(pitch)).toBeGreaterThan(171);
      expect(centreY + 0.165 * focal).toBeLessThan(height);
    }
  });

  test.each(["wide", "tall"] as const)("the start flags stay below the horizon, %s", (setting) => {
    const [width, height] = setting === "wide" ? [1280, 632] : [390, 844];
    const { focal, centreY, pitch, distance } = rideLayout(setting, width, height);
    const camera = new Camera()
      .place(0, 0, 0.42 + Math.sin(pitch) * distance, 0, pitch)
      .lens(focal, width / 2, centreY);
    for (const ahead of [2, 5, 20, 100]) {
      expect(camera.project(ahead, 3, FLAG_HIGH)[1]).toBeGreaterThan(camera.horizon);
    }
  });

  test.each([
    [390, 844],
    [360, 640],
  ])("the whole car stays above the touch buttons at %i x %i", (width, height) => {
    const { focal, centreY, pitch, distance } = rideLayout("tall", width, height, 178);
    // As the scene places its camera behind a car at the origin that points along x.
    const camera = new Camera()
      .place(0.25 - Math.cos(pitch) * distance, 0, 0.42 + Math.sin(pitch) * distance, 0, pitch)
      .lens(focal, width / 2, centreY);
    const corners = [-0.94, 0.98].flatMap((x) => [-0.7, 0.7].map((y) => camera.project(x, y, 0)));
    expect(Math.max(...corners.map(([, y]) => y))).toBeLessThan(height - 170);
    expect(Math.min(...corners.map(([x]) => x))).toBeGreaterThan(0);
    expect(Math.max(...corners.map(([x]) => x))).toBeLessThan(width);
  });
});

describe("shapes on the canvas", () => {
  const drawn = () => {
    const places: [x: number, y: number][] = [];
    const add = (x: number, y: number) => {
      places.push([x, y]);
    };
    return { places, pen: { moveTo: add, lineTo: add } };
  };
  const camera = () => new Camera().place(0, 0, 2, 0, 0.3).lens(880, 720, 500, 1440);
  const square = (x: number, y: number): Spot[] => [
    [x, y, 0],
    [x + 2, y, 0],
    [x + 2, y + 2, 0],
    [x, y + 2, 0],
  ];

  test("nothing far beside the camera reaches the canvas, which cannot take huge numbers", () => {
    const { places, pen } = drawn();
    for (let aside = -60; aside <= 60; aside++) polygon(pen, camera(), square(-0.5, aside));
    expect(places.length).toBeGreaterThan(0);
    expect(Math.max(...places.flat().map(Math.abs))).toBeLessThan(10_000);
  });

  test("a body projects as each of its corners does", () => {
    const place = camera().forBody(12, -3, 0.7)([0.5, -0.4, 0.3]);
    const [cos, sin] = [Math.cos(0.7), Math.sin(0.7)];
    const same = camera().project(12 + 0.5 * cos + 0.4 * sin, -3 + 0.5 * sin - 0.4 * cos, 0.3);
    place.forEach((value, i) => {
      expect(value).toBeCloseTo(same[i] ?? NaN, 8);
    });
  });

  test("the outlines of a shadow enclose the shadow of every corner of the kart", () => {
    const faces = kartFaces([180, 40, 30], 0.2, false);
    for (const heading of [0, 1, 2.5, -2]) {
      const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
      const fall = ([x, y, z]: Spot) =>
        [x + z * (SHADOW_X * cos + SHADOW_Y * sin), y + z * (SHADOW_Y * cos - SHADOW_X * sin)] as const;
      const outlines = shadowOutlines(faces, heading).map((outline) => outline.map(fall));
      expect(outlines.flat().length).toBeLessThan(faces.flatMap(({ corners }) => corners).length / 3);
      const missed = faces
        .filter(({ body }) => body !== null)
        .flatMap(({ corners }) => corners.map(fall))
        .filter(([x, y]) => {
          return !outlines.some((outline) =>
            outline.every(([ax, ay], i) => {
              const [bx, by] = outline[(i + 1) % outline.length] ?? [ax, ay];
              return (bx - ax) * (y - ay) - (by - ay) * (x - ax) > -0.02;
            }),
          );
        });
      expect(missed).toEqual([]);
    }
  });
});

describe("laps and time", () => {
  const track = oval();
  const road = new SceneRoad(track, centred(track, true));

  test("a car that left the road comes to rest beside it", () => {
    const lap = new RecordedLap(lapWith(track, () => 15, "left_road", 30), road);
    expect(lap.last).toBeGreaterThan(lap.end);
    expect(lap.poses.at(-1)?.speed).toBe(0);
  });

  test("a finished lap rolls out and keeps its exact time", () => {
    const recording = lapWith(track, () => 15);
    const lap = new RecordedLap(recording, road);
    expect(lap.end).toBe(recording.time);
    expect(lap.at(lap.last).progress).toBeGreaterThan(track.length);
  });

  test("the clock stops at the end, repeats only when asked, and steps", () => {
    const clock = new Clock();
    clock.follow({ end: 2, last: 3 });
    for (let i = 0; i < 80; i++) clock.advance(0.05);
    expect([clock.time, clock.isOver]).toEqual([3, true]);
    clock.step(-1);
    expect([clock.time, clock.paused]).toEqual([2, true]);
    clock.toggle();
    expect([clock.time, clock.paused]).toEqual([0, false]);
    clock.repeatAfter = 0.5;
    for (let i = 0; i < 75; i++) clock.advance(0.05);
    expect(clock.time).toBeLessThan(1);
  });
});

describe("signs", () => {
  const room: SignRoom = {
    width: 104,
    height: 50,
    left: 8,
    right: 1000,
    top: 60,
    bottom: 600,
    taken: [],
  };

  test("do not cover each other, however close their places are", () => {
    const anchors = [
      [500, 300],
      [520, 305],
      [540, 296],
      [980, 200],
    ] as const;
    const signs = placeSigns(anchors, room);
    expect(signs).toHaveLength(4);
    signs.forEach((a, i) => {
      expect(a.x + room.width).toBeLessThanOrEqual(room.right);
      expect(a.stem.toX).toBe(anchors[i]?.[0]);
      expect(Math.abs(a.stem.toY - (anchors[i]?.[1] ?? 0))).toBeLessThanOrEqual(3);
      for (const b of signs.slice(i + 1)) {
        const apart = Math.abs(a.x - b.x) >= room.width || Math.abs(a.y - b.y) >= room.height;
        expect(apart).toBe(true);
      }
    });
  });

  test("keep out of the places that the page needs", () => {
    const [sign] = placeSigns([[230, 200]], { ...room, taken: [[0, 0, 200, 190]] });
    expect((sign?.x ?? 0) >= 200 || (sign?.y ?? 0) >= 190).toBe(true);
  });

  test("are fewer if there is no room, and the first ones stay", () => {
    const narrow = { ...room, right: 240, top: 44, bottom: 124 };
    const places = [
      [60, 120],
      [180, 122],
      [120, 118],
    ] as const;
    const signs = placeSigns(places, narrow);
    expect(signs.map(({ stem }) => stem.toX)).toEqual([60, 180]);
    expect(placeSigns(places, { ...narrow, bottom: 90 })).toEqual([]);
  });
});
