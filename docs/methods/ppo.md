# Learning

## The algorithm

Proximal policy optimisation (Schulman et al., 2017, [arXiv:1707.06347](https://arxiv.org/abs/1707.06347)) with generalised advantage estimation (Schulman et al., 2015, [arXiv:1506.02438](https://arxiv.org/abs/1506.02438)). It is written here in about 250 lines on top of PyTorch tensors and Adam.

One round:

1. 512 cars drive 64 decisions each with the current policy.
2. The critic judges every state, and the advantage of every action is estimated.
3. Policy and critic learn from the 32,768 decisions in up to six passes. The passes stop when the policy has moved too far from the one that collected the data.
4. The statistics that scale the inputs are updated. This happens last, because the stored densities belong to the old scaling.

The policy is a Gaussian whose mean comes from a network with two hidden layers of 64 units. Its spread is one learned number per action. The critic is a separate network with 128 units per layer. Together they have about 26,000 parameters, and only the 5,800 of the policy go to the browser.

### Failure and time limit

A car that leaves the road has failed, and nothing follows: the state it reached is worth 0. A car that is stopped by the 30 s limit could have driven on, so the state it reached keeps its value. Mixing up the two is a common mistake that teaches the critic to expect the end of an episode it cannot see. The test uses a world that pays 1 per step and is cut off after five steps. With a discount of 0.9 its states are worth 10, and that is what the critic has to learn.

### Actions outside the limits

A Gaussian has no limits, but the controls do. Two ways were compared with two seeds each on easy tracks (10 million decisions, then 400 unseen tracks):

| | Easy tracks finished | All levels finished | Mean speed on easy tracks |
|---|---|---|---|
| Clipping | 97.5 %, 95.8 % | 77.0 %, 81.5 % | 15.2, 15.1 m/s |
| Squashing with tanh | 95.5 %, 96.8 % | 81.0 %, 78.0 % | 15.0, 15.2 m/s |

There is no clear difference. Clipping is used because it is simpler.

These policies were trained on easy tracks only, which is also why they fail on many of the harder ones.

## The world

The policy decides 20 times per second and holds each action for two time steps.

**Reward** per decision: 0.1 per metre along the centre line, −5 for leaving the road, and a small price for moving the steering command. Progress is signed, so driving back and forth earns nothing. Tests check that waiting, circling on the spot and crashing earn less than slow honest driving.

A second reward also charges for sliding, which is asking for more grip than there is. With five seeds each, the two could not be told apart on the validation tracks (98.0 % and 97.0 % finished, laps 8.4 % and 8.6 % slower than the reference), so the simpler one is used. A third one, with −20 instead of −5 for leaving the road, was tried with one seed: 96.0 % and 10.3 %. The full comparison is in [results.md](../results.md).

**Curriculum:** the training tracks are sorted by measured difficulty. Cars start on the easiest part of them, and more are opened while enough episodes end without a failure. A training without it did as well within the spread of the seeds.

Every seed trains on its own 4,096 tracks and starts at random places. Validation tracks are used to watch the training and to compare settings. Test tracks are used once, at the end.

## How it is checked

| Test | What it would catch |
|---|---|
| Advantages against the direct double sum | errors at the ends of episodes |
| Densities against PyTorch's distributions | errors in the tanh correction |
| One-step world with a known best action | sign errors, broken ratio or clipping |
| Cart that has to be stopped at 0; the best cost follows from the Riccati equation. PPO has to come within 10 % | errors in credit over time |
| World cut off by a time limit | truncation treated as failure |
| Two runs with the same seed | hidden randomness |
| 300,000 decisions on easy tracks, driven on unseen ones | anything that stops learning to drive |
