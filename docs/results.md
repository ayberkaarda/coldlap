# Results

Every number here comes from tracks that no policy saw during training. The settings, the reward and the training length were chosen on 200 validation tracks. After that, the 500 test tracks and the 50 drawings were opened once, on 23 December 2026, and nothing was changed because of what they showed.

A table cell shows the median of five training seeds, with the lowest and the highest in brackets. "Slower than the reference" is the median over the finished laps of lap time divided by the time of the [computed reference](methods/reference.md), minus one.

## Test tracks

|  | Finished | Slower than the reference |
| --- | --- | --- |
| Main | 97.2% (96.4% to 98.4%) | 8.5% (7.6% to 9.1%) |
| Price on sliding | 97.6% (96.2% to 98.2%) | 8.7% (8.2% to 10.5%) |
| Without curvature ahead | 94.6% (91.4% to 95.6%) | 15.1% (13.1% to 16.6%) |
| Without curriculum | 96.2% (95.4% to 98.2%) | 8.6% (8.0% to 9.5%) |
| Three rays instead of nine | 95.8% (94.0% to 98.0%) | 12.9% (12.1% to 13.9%) |
| Hand-written driver | 98.6% | 18.0% |

500 tracks, five policies per row, 60 million decisions each. The hand-written driver needs no training, so it has one value.

- **The policy is fast, the hand-written driver is safe.** Pure pursuit with a speed profile finishes more tracks, but it is about twice as far from the reference. It also knows the whole track before it starts; the policy sees 52 m ahead.
- **The curvature ahead matters most.** Without it, more cars leave the road and laps are clearly slower. The ranges of the five seeds do not overlap.
- **Fewer rays cost time.** With three rays instead of nine, laps are slower for every seed. The difference in finished tracks is within the spread.
- **The curriculum shows no clear effect.** Starting with all tracks from the beginning gives results within the spread. It stays in the main setting because it was chosen before this was known.
- **A price on sliding changes nothing that can be measured.** This is the second reward: it also charges the car for asking for more grip than there is. Both rewards are equal within the spread.

No policy ever beat the reference. The closest finished lap was 2.5 % slower.

## By difficulty

[Difficulty](methods/simulator.md#track) is the total turning of the road, weighted by its width. An oval has about 6.

|  | Difficulty | Tracks | Finished | Slower than the reference | Metres until failure |
| --- | --- | --- | --- | --- | --- |
| Main | all | 500 | 97.2% (96.4% to 98.4%) | 8.5% (7.6% to 9.1%) | 145 (22 to 162) |
| Main | 0 to 6 | 158 | 100.0% (98.7% to 100.0%) | 7.2% (6.9% to 7.8%) | 232 (207 to 256) |
| Main | 6 to 9 | 124 | 98.4% (96.8% to 99.2%) | 8.3% (7.3% to 8.9%) | 62 (40 to 283) |
| Main | 9 to 14 | 110 | 97.3% (93.6% to 99.1%) | 9.6% (8.3% to 10.1%) | 165 (47 to 426) |
| Main | 14 and more | 108 | 93.5% (87.0% to 97.2%) | 9.6% (8.5% to 10.4%) | 237 (12 to 366) |
| Hand-written driver | all | 500 | 98.6% | 18.0% | 142 |
| Hand-written driver | 0 to 6 | 158 | 100.0% | 19.4% | - |
| Hand-written driver | 6 to 9 | 124 | 100.0% | 16.5% | - |
| Hand-written driver | 9 to 14 | 110 | 99.1% | 18.0% | 181 |
| Hand-written driver | 14 and more | 108 | 94.4% | 18.2% | 132 |

"Metres until failure" is the median over the tracks on which a car left the road, so few and very different laps are behind it.

## Where the policies fail

![Twelve small maps of tracks with crosses where cars left the road](images/failures.svg)

In 69 of 2,500 laps the car left the road. It never ran out of time.

- **Tight bends.** On tracks whose tightest radius is below 7 m, 6.7 % of the laps failed; between 7 and 8 m 5.5 %, between 8 and 10 m 3.1 %, above that 0.9 %.
- **Most failures belong to a policy, not to a track.** 42 of the 53 tracks with a failure were failed by one of the five policies only. One track was failed by four, none by all five.
- **The first metres.** 15 of the 69 failures happened within 30 m of the start.

One weakness was found outside the test set: a plain loop with three lobes, drawn in 288 sizes and starting places. The five policies finished 98 %, 77 %, 97 %, 90 % and 100 % of them. A policy with a good average can still have a shape that it does not like.

## Drawings

**No person drew these.** They come from a [model of a shaky hand](../src/coldlap/track/hand.py): drift, tremor, cut corners, and ends that miss each other. They test the repair of strokes and the shapes that come out of it, not what people really draw.

|  | Finished | Metres until failure |
| --- | --- | --- |
| Main | 94.0% (92.0% to 100.0%) | 25 (14 to 285) |
| Hand-written driver | 100.0% | - |

![Fifty small maps with the stroke in red over the repaired road](images/drawings.svg)

Drawings have no computed reference. The five policies finished 50, 47, 46, 47 and 49 of the 50.

## Training

![Finishing rate on validation tracks over the decisions of a training](images/learning-curves.svg)

One training takes 27 to 52 minutes with two threads on a Ryzen 5 7600, depending on how many others run next to it. The median policy finishes 80 % of the validation tracks after 2 minutes, 90 % after 6 and 95 % after 15.

## On the validation tracks

These are the numbers behind the choice of the reward. 200 tracks:

| Reward | Finished | Slower than the reference |
|---|---|---|
| Main | 98.0% (94.5% to 99.0%) | 8.4% (7.6% to 9.4%) |
| Price on sliding | 97.0% (95.5% to 98.0%) | 8.6% (8.2% to 10.2%) |

The test tracks put the two in the other order (97.2 % and 97.6 %). The choice stays, because the test set is not there to choose from. Neither difference is larger than the spread between seeds.

## Repeat it

The trained policies are attached to the [release](https://github.com/ayberkaarda/coldlap/releases/latest) as `policies.zip`. With them unpacked into `policies/`:

```sh
uv run coldlap evaluate policies/base-1.pt policies/base-2.pt policies/base-3.pt policies/base-4.pt policies/base-5.pt \
  --split test --tracks 500 --references results/reference-test.json --name Main
```

To train one again: `uv run coldlap train configs/base.toml --folder runs/base-1 --seed 1 --threads 2`. The same seed gives the same policy on the same machine and thread count.

The complete results, with every lap time, every place of failure, and the commit, processor and package versions, are in [`results/`](../results). The files of the policies and of the evaluation name two commits, because the evaluation code changed after the training had started; the simulator did not.
