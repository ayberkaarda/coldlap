# 0003: Distances and curvature instead of images

Status: accepted, 2026-12-23

## Context

Learning from images needs far larger networks and more samples than one night on a CPU allows. An observation in track coordinates that includes the lap or the position would let a policy remember a track.

## Decision

The policy receives distances to the edge of the road along fixed rays, its speed, steering angle and slip, and the curvature and width of the road at some points ahead. Everything is expressed in the frame of the car and scaled.

## Consequences

- Nothing in the observation identifies a track, so driving an unseen one is possible.
- Mirroring the world mirrors the observation, which tests can check.
- The curvature ahead is knowledge a real car would take from a map. An ablation without it shows how much it matters.
