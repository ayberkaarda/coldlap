<div align="center">

# COLDLAP

**A car that drives the road you draw, the first time it sees it. The policy was trained on an ordinary CPU with a PPO written from scratch, tested once on 500 unseen tracks, and compared with a computed reference lap. It runs in your browser, without a server.**

English | [Türkçe](README.tr.md)

[![CI](https://github.com/ayberkaarda/coldlap/actions/workflows/ci.yml/badge.svg)](https://github.com/ayberkaarda/coldlap/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ayberkaarda/coldlap)](https://github.com/ayberkaarda/coldlap/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

### [Draw a road →](https://ayberkaarda.github.io/coldlap/)

<img src="docs/images/en/ride.png" alt="A red kart seen from behind on a road that a visitor drew, at 71 km/h, 4.9 s after the start. Below left the area to draw a new road, above right a map of this one" width="900">

</div>

> **Version 1.0.0.** On the development machine all targets of the plan were met but one: with 50 traces, Firefox draws 59 pictures per second instead of 60. See [Measured against the targets](#measured-against-the-targets). The page has not been tried on a real phone, in Safari or with a screen reader yet. See [Known limitations](#known-limitations).

**Worth a look:**

- **It drives roads, not a road.** Many driving demos show an agent on the track it was trained on. This policy finished 97.2 % of 500 tracks it had never seen (median of five seeds), and you can check it at once by drawing one ([Results](docs/results.md)).
- **Compared with optimal control.** The reference is a minimum-time problem with the same limits, solved with IPOPT and then *driven* in the simulator. Only laps that the simulator accepts count. The policy is 8.5 % slower ([Reference laps](docs/methods/reference.md)).
- **The losses are published, too.** A hand-written driver finishes more tracks than the policy, though its laps are twice as far from the reference. There is a gallery of failures, and a plain shape on which one of the five seeds fails every fourth time.
- **PPO without a library, and proof that it works.** Before it saw a car, it had to solve two small problems whose best answer is known. Treating a time limit as a failure, a common mistake, has its own test ([Learning](docs/methods/ppo.md)).
- **Two simulators, one physics.** The car exists in Python with Numba and in TypeScript. Stored single steps have to agree within 1e-9 in Node.js, Chromium and Firefox, or CI fails ([Browser](docs/methods/browser.md)).
- **The test set was opened once.** Reward, settings and training length were chosen on separate validation tracks. When the test set later put the two rewards in the other order, the choice stayed.
- **Small and quick.** 5,800 parameters, under an hour of training with two threads, 0.03 ms per decision in Chromium.

## Demo

<img src="docs/images/demo.webp" alt="Recording: a road is drawn with one stroke, the car drives off, the page explains the slowest bend, and a slider goes through the training from a car that does not move, over three that leave the road, to one that finishes in 24.1 s" width="900">

Recorded from the real page with the real policy, step by step in a headless browser. Driving plays at its real speed. It shows the first six seconds of the lap, not all of it. A wait of about 0.3 s is cut out, and the mouse pointer was added.

## Features

- **Draw.** One stroke with mouse or finger, or points with the keyboard. The page closes gaps, smooths, and widens bends that are too tight. If a road is impossible, it shows where and why, and your line stays.
- **Watch.** The car starts within three seconds. On the example roads, a blue car drives the computed reference.
- **Why slow?** Speed, pedal and grip for every metre, the places where most time is lost, and the view from there.
- **How did it learn?** A slider over 14 stages of the training. All of them drive your road at the same time.
- **What it measures.** The nine distances the policy gets, next to its steering and pedal.
- **Your turn.** Drive the same road with keyboard or touch, with the policy as a rival.
- **Share.** The road is in the part of the link after `#`, which browsers do not send to a server.
- **Turkish and English**, both complete. With reduced motion the page stands still and moves in steps.

Non-goals: realistic tyres, camera images as input, traffic, real vehicles, and training in the browser.

## Architecture

```mermaid
flowchart LR
  subgraph PY["Python, on your own computer"]
    GEN["Tracks<br/>generator, repair, validator"]
    SIM["Simulator<br/>Numba, thousands of cars"]
    PPO["PPO<br/>PyTorch"]
    REF["Reference lap<br/>CasADi + IPOPT"]
    EVAL["Evaluation<br/>seeds, ablations, failures"]
  end
  subgraph WEB["Browser, no server"]
    TS["Simulator and repair<br/>TypeScript"]
    ORT["Policy<br/>ONNX Runtime in a worker"]
    UI["Page<br/>React + Canvas 2D"]
  end
  GEN --> SIM
  SIM <--> PPO
  GEN --> REF
  REF -- "driven laps only" --> EVAL
  PPO --> EVAL
  PPO -- "14 ONNX files" --> ORT
  SIM -. "golden vectors" .-> TS
  TS <--> ORT
  TS --> UI
```

The simulator knows no rewards and the learning code knows no geometry; they meet in one class. Every result names its settings, commit, seeds, tracks and processor.

**From a stroke to a lap**

```mermaid
sequenceDiagram
  participant V as Visitor
  participant P as Page
  participant R as Repair and validator
  participant W as Worker
  V->>P: one stroke
  P->>R: points in metres
  alt cannot be driven
    R-->>P: place and reason
    P-->>V: the line stays, the place is marked
  else road
    R-->>P: nodes one metre apart
    P->>W: road and policy
    loop 20 times per second of driving
      W->>W: measure, decide, two physics steps
    end
    W-->>P: the whole lap
    P-->>V: the car drives
  end
```

## Screenshots

From the real page in a headless browser, on the same drawn road.

### Why slow?

The height of the wall is the speed. This road is new, so there is no reference, and the signs show the slowest bends.

![The road as a wall whose height is the speed, with signs at the four slowest bends, and curves of speed, pedal and grip over the metres](docs/images/en/why-slow.png)

### How did it learn?

After 46 hours of driving, which are about two minutes of training, it finishes this road.

![Several grey karts from other stages drive in front of the red one; a slider and a list compare 14 stages of the training](docs/images/en/how-it-learned.png)

### What it measures

![Yellow lines from the car to the edges of the road show the distances it measures. A panel lists them with the steering and the pedal](docs/images/en/what-it-measures.png)

### Your turn

![The visitor drives the yellow kart next to the red one of the policy](docs/images/en/drive-yourself.png)

### A road that does not work

![A crossing line with a red circle at the crossing and the reason](docs/images/en/refused.png)

### On a phone

<img src="docs/images/en/phone.png" alt="The page at the size of a phone, with the kart above and the controls below" width="260">

## Results

Median of five training seeds, lowest and highest in brackets, on 500 test tracks:

| | Finished | Slower than the computed reference |
|---|---|---|
| **Main policy** | **97.2 %** (96.4 to 98.4) | **8.5 %** (7.6 to 9.1) |
| With a price on sliding | 97.6 % (96.2 to 98.2) | 8.7 % (8.2 to 10.5) |
| Without curvature ahead | 94.6 % (91.4 to 95.6) | 15.1 % (13.1 to 16.6) |
| Without curriculum | 96.2 % (95.4 to 98.2) | 8.6 % (8.0 to 9.5) |
| Three rays instead of nine | 95.8 % (94.0 to 98.0) | 12.9 % (12.1 to 13.9) |
| Hand-written driver | 98.6 % | 18.0 % |

Seeing the curvature ahead matters most. The curriculum and the price on sliding make no difference larger than the spread between seeds. The hand-written driver knows the whole track in advance and uses three quarters of the grip, which is safe and slow.

![Finishing rate on validation tracks over the decisions of a training, five seeds](docs/images/learning-curves.svg)

Results by difficulty, the failures and all drawings are in [docs/results.md](docs/results.md).

### Measured against the targets

The targets were set before the first line of code. Ryzen 5 7600, 12 threads, Windows 11.

| Area | Target | Measured | Met |
|---|---|---|---|
| Finished, 500 unseen tracks | at least 95 % | 97.2 %, median of five seeds | yes |
| Gap to the computed reference | at most 15 % | 8.5 % | yes |
| Finished, 50 drawings | at least 90 % | 94 %. **A model of a shaky hand made them, not people** | yes |
| Training per seed | at most 8 h | 27 to 52 min with two threads | yes |
| Simulator with sensors | at least 1 million car steps/s | 2.7 million, 12 threads | yes |
| Decision in the browser | at most 2 ms on a mid-range laptop | 0.03 ms Chromium, 0.09 ms Firefox. **On this desktop; no laptop was measured** | here |
| Picture with 50 traces | 60 per second | 68 in Chromium, the limit of the display. **59 in Firefox, 56 to 58 in Chromium without a graphics card** | Chromium only |
| First drive after the stroke | at most 5 s | 2.4 s | yes |
| Download for the first drive | at most 5 MB | 4.3 MB | yes |

## Tech stack

| Component | Path | Stack |
|---|---|---|
| Tracks and simulator | [`src/coldlap/track`](src/coldlap/track), [`sim`](src/coldlap/sim) | Python 3.13, NumPy, Numba |
| Learning | [`src/coldlap/learn`](src/coldlap/learn) | Own PPO on PyTorch, CPU build |
| Reference lap | [`src/coldlap/reference`](src/coldlap/reference) | CasADi with IPOPT |
| Evaluation, export | [`evaluate`](src/coldlap/evaluate), [`export`](src/coldlap/export) | Pydantic, ONNX |
| Page | [`playground`](playground) | TypeScript, React, Canvas 2D, ONNX Runtime Web, Tailwind CSS |
| Tests | | pytest, Hypothesis, Vitest, Playwright, axe |

## Quick start

**Use it.** Open [ayberkaarda.github.io/coldlap](https://ayberkaarda.github.io/coldlap/).

**Build it.** Needs [uv](https://docs.astral.sh/uv/) 0.13.9, Node.js 26.15.1, pnpm 12.30.1 and [just](https://just.systems/) 1.60.0.

```sh
git clone https://github.com/ayberkaarda/coldlap.git
cd coldlap
just setup                                                       # install the locked packages
pnpm --dir playground dev                                        # the page on your computer
uv run coldlap train configs/easy.toml --folder runs/easy        # a first policy, a few minutes
uv run coldlap train configs/base.toml --folder runs/base-1 --seed 1 --threads 2
uv run coldlap evaluate runs/base-1/final.pt                     # on the validation tracks
```

The trained policies are attached to the [release](https://github.com/ayberkaarda/coldlap/releases/latest). [docs/results.md](docs/results.md#repeat-it) shows how to repeat the published table with them.

## Running tests

```sh
just check        # everything below
just python       # format, lint, strict types, tests
just playground   # types, lint, unit tests, build
just e2e          # browser tests in Chromium and Firefox, headless
```

## CI

- **python:** on Windows and Linux: format, lint, strict types, all tests, among them a short training that has to beat a random policy.
- **playground:** types, lint, unit tests, and browser tests with the comparison of the two simulators and accessibility checks.
- **supply-chain:** secrets in the history, known vulnerabilities, risky settings.
- **pages:** publishes the page after every merge.

## Security notes

- **The page sends nothing.** There is no server, account or telemetry. The content security policy allows only the page's own files.
- **Links and files are hostile input.** Shared roads, policies and stored laps are checked for size, version and content before use.
- **Policies are loaded as weights only**, so a file cannot run code.
- **Licences travel along** with the page: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Project status

| Phase | Scope | Status |
|---|---|---|
| 0 | Packages, CI, decisions | Done |
| 1 | Tracks and simulator | Done |
| 2 | PPO, small problems, first policy | Done |
| 3 | Reference laps and the hand-written driver | Done |
| 4 | Five seeds, two rewards, ablations, test set | Done |
| 5 | Simulator and policy in the browser | Done |
| 6 | The page | Done |
| 7 | Hosting, documentation, release | Done |

### Known limitations

- **It leaves the road sometimes.** Most often in bends with a radius below 8 m. Some policies also dislike single plain shapes; on one, the five seeds finished between 77 % and 100 % of the variants.
- **The page uses the best of the five policies**, chosen on validation tracks (seed 5; 97.4 % on the test tracks). The tables use all five.
- **No person drew the test drawings.** They imitate a hand. How well real drawings go, only visitors can tell.
- **Not tried:** a real phone, Safari, a screen reader, a slow network.
- **The reference is a local optimum**, not the fastest possible lap.
- **The kart is imaginary.** Its limits are plausible, not measured on a real one.

## Project structure

```text
coldlap/
├── src/coldlap/
│   ├── track/        Generator, repair of drawings, validator
│   ├── sim/          Car, sensors, thousands of cars per call
│   ├── learn/        PPO, reward, curriculum
│   ├── reference/    Optimal control and the hand-written driver
│   ├── evaluate/     Studies, tables, figures
│   └── export/       ONNX files, stored laps, golden vectors
├── playground/       The page, with its own simulator
├── configs/          Settings of every published training
├── golden/           What both simulators have to agree on
├── results/          Every lap of every published table
├── tests/
└── docs/
```

## Documentation

| Document | Contents |
|---|---|
| [docs/results.md](docs/results.md) | All results, by difficulty, with failures |
| [docs/methods/simulator.md](docs/methods/simulator.md) | Tracks, car, sensors and their checks |
| [docs/methods/ppo.md](docs/methods/ppo.md) | The algorithm, the reward and how it is tested |
| [docs/methods/reference.md](docs/methods/reference.md) | Reference laps and the hand-written driver |
| [docs/methods/browser.md](docs/methods/browser.md) | Two equal simulators, the policy in the browser |
| [docs/adr/](docs/adr/) | Decisions: [0001](docs/adr/0001-cpu-only.md) CPU only, [0002](docs/adr/0002-vehicle-model.md) vehicle model, [0003](docs/adr/0003-observation.md) what the policy sees, [0004](docs/adr/0004-two-simulators.md) two simulators, [0005](docs/adr/0005-own-ppo.md) own PPO |
| [docs/DECISIONS.md](docs/DECISIONS.md), [docs/versions.md](docs/versions.md) | Small decisions, versions |

## License

Apache-2.0, see [LICENSE](LICENSE). The font Archivo is under the SIL Open Font License 1.1.
