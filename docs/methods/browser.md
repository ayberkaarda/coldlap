# The simulator in the browser

The playground does not ask a server for a lap. The car, its sensors, the repair of drawings and the policy all run in the browser.

## Two simulators that are equal

The simulator exists in Python (`src/coldlap/sim`) and in TypeScript (`playground/src/sim`). `coldlap golden` writes the file [`golden/simulator.json`](../../golden/simulator.json), which holds:

- 4 tracks with their curvature and direction,
- 400 single steps with the state before, the action, the state after, and all 23 inputs of the policy. Some cars slide, some leave the road, and some cross the start line,
- 29 strokes with the repaired line, or with the reason and the place of the refusal.

The largest allowed difference is 1e-9 (metres, radians or metres per second) for each value. The comparison runs in Node.js, Chromium and Firefox. A test in Python fails if the file is older than the physics.

Python on Linux and Windows once disagreed about the segment next to the car. On the outside of a bend, the nearest point of the centre line is often a node, and a node belongs to two segments at exactly the same distance. Both simulators now take the first of them unless the second is nearer by a margin.

Whole laps are not compared step by step, because a control loop amplifies differences in the last digit. One stored lap has to end the same way in both languages, with lap times less than 0.05 s apart.

## The policy

A policy is an ONNX file of about 26 kB. Its notes name the order of the inputs, the number of training decisions, the seed and the commit. The page refuses a file with other inputs. The input mask and the scaling are part of the network, so the page passes plain metres and seconds.

PyTorch, ONNX Runtime for Python and ONNX Runtime for the browser agree within 1e-5 on 1,000 observations.

## Speed

One decision, including the simulator, the sensors and one message to the worker per lap:

| Browser | Time per decision |
|---|---|
| Chromium | 0.03 ms |
| Firefox | 0.09 ms |

Measured on a Ryzen 5 7600 with one thread, while a training was running on the same machine. The target is 2 ms on a mid-range laptop. No such laptop was measured, but the margin is more than a factor of 20.
