"""A training run: settings, rounds, checkpoints and logs."""

import math
import time
import tomllib
from collections.abc import Callable
from pathlib import Path
from typing import NamedTuple

import numba
import numpy as np
import torch
from pydantic import BaseModel, ConfigDict, Field
from torch.utils.tensorboard import SummaryWriter

from coldlap import provenance
from coldlap.compiled import Floats
from coldlap.evaluate.laps import Driver, drive_laps
from coldlap.learn.driving import DrivingConfig, DrivingEnvironment, input_mask
from coldlap.learn.policy import Policy
from coldlap.learn.ppo import Learner, PpoConfig
from coldlap.sim import observation
from coldlap.sim.batch import Fleet
from coldlap.track import TrackSet
from coldlap.track.generate import Split, generate

FORMAT = 1


class TrainingConfig(BaseModel):
    """Everything that decides the result of a run, apart from seed, machine and threads."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    decisions: int = Field(ge=1)
    """Decisions of all cars together. A round is always finished."""
    stages: int = Field(default=14, ge=2)
    """Policies that are kept from the first to the last, for the learning replay."""
    validation_tracks: int = Field(default=200, ge=1)
    validation_level: float | None = Field(default=None, ge=0.0, le=1.0)
    ppo: PpoConfig = PpoConfig()
    driving: DrivingConfig = DrivingConfig()


class Progress(NamedTuple):
    """One line of the training log."""

    round: int
    decisions: int
    minutes: float
    reward: float
    unfailed: float
    open: float
    validation: float | None


def load_config(path: Path) -> TrainingConfig:
    """Read settings from a TOML file."""
    with path.open("rb") as file:
        return TrainingConfig.model_validate(tomllib.load(file))


def save_policy(
    path: Path,
    policy: Policy,
    config: TrainingConfig,
    seed: int,
    decisions: int,
    origin: provenance.Provenance,
) -> None:
    """Store a policy with all that is needed to rebuild and trace it.

    `origin` has to be collected when the training starts. The repository may change meanwhile.
    """
    torch.save(
        {
            "format": FORMAT,
            "inputs": list(observation.NAMES),
            "config": config.model_dump_json(),
            "seed": seed,
            "decisions": decisions,
            "origin": origin.model_dump_json(),
            "weights": policy.state_dict(),
        },
        path,
    )


class StoredPolicy(NamedTuple):
    """A policy read from a file."""

    policy: Policy
    config: TrainingConfig
    seed: int
    decisions: int
    origin: provenance.Provenance


def load_policy(path: Path) -> StoredPolicy:
    """Read a policy. Only tensors and plain values are loaded, never code."""
    data = torch.load(path, map_location="cpu", weights_only=True)
    if data.get("format") != FORMAT:
        raise ValueError(f"{path.name} has format {data.get('format')}, expected {FORMAT}")
    if data["inputs"] != list(observation.NAMES):
        raise ValueError(f"{path.name} expects other inputs than this version provides")
    config = TrainingConfig.model_validate_json(data["config"])
    policy = Policy(observation.SIZE, 2, config.ppo.hidden, config.ppo.critic, config.ppo.bounds)
    policy.load_state_dict(data["weights"])
    origin = provenance.Provenance.model_validate_json(data["origin"])
    return StoredPolicy(policy.eval(), config, data["seed"], data["decisions"], origin)


def as_driver(policy: Policy, hidden_inputs: tuple[str, ...] = ()) -> Driver:
    """Drive with the policy, without randomness. It sees the observation and nothing else."""
    mask = input_mask(hidden_inputs)

    @torch.no_grad()
    def drive(fleet: Fleet) -> Floats:
        seen = np.empty((len(fleet), observation.SIZE))
        observation.observe(fleet, seen)
        actions: Floats = policy(torch.from_numpy((seen * mask).astype(np.float32))).numpy()
        return actions

    return drive


def stage_rounds(rounds: int, stages: int) -> list[int]:
    """Rounds after which a policy is kept: dense at the start, where most changes."""
    ratio = np.geomspace(1.0, rounds + 1.0, stages) - 1.0
    chosen = sorted({round(float(value)) for value in ratio})
    # Early values round to the same number. Fill up with the smallest unused ones.
    unused = (k for k in range(rounds + 1) if k not in set(chosen))
    while len(chosen) < min(stages, rounds + 1):
        chosen.append(next(unused))
    return sorted(chosen)


def train(
    config: TrainingConfig,
    seed: int,
    folder: Path,
    threads: int,
    report: Callable[[Progress], None],
) -> Path:
    """Run a training and return the file of the final policy.

    The final policy is the last one. Validation is only logged and chooses nothing.
    """
    origin = provenance.collect()
    numba.set_num_threads(threads)
    torch.set_num_threads(threads)
    folder.mkdir(parents=True)
    (folder / "config.json").write_text(config.model_dump_json(indent=2) + "\n", encoding="utf-8")
    environment = DrivingEnvironment(config.driving, seed)
    learner = Learner(environment, config.ppo, seed)
    validation = TrackSet(
        [
            generate(Split.VALIDATION, i, config.validation_level)
            for i in range(config.validation_tracks)
        ]
    )
    driver = as_driver(learner.policy, config.driving.hidden_inputs)

    per_round = config.ppo.steps * config.driving.cars
    rounds = math.ceil(config.decisions / per_round)
    keep = set(stage_rounds(rounds, config.stages))
    check = max(1, rounds // 40)
    start = time.perf_counter()
    if 0 in keep:
        save_policy(folder / f"stage-{0:010d}.pt", learner.policy, config, seed, 0, origin)
    with SummaryWriter(folder) as log:
        for number in range(1, rounds + 1):
            result = learner.round(1.0 - (number - 1) / rounds)
            open_share = environment.open
            unfailed = environment.end_round()
            rate = None
            if number % check == 0 or number == rounds:
                rate = drive_laps(validation, driver).finishing_rate
                log.add_scalar("validation/finishing_rate", rate, learner.steps)
            progress = Progress(
                round=number,
                decisions=learner.steps,
                minutes=(time.perf_counter() - start) / 60.0,
                reward=result.mean_reward,
                unfailed=unfailed,
                open=open_share,
                validation=rate,
            )
            log.add_scalar("driving/unfailed", unfailed, learner.steps)
            log.add_scalar("driving/open", open_share, learner.steps)
            log.add_scalar("driving/minutes", progress.minutes, learner.steps)
            for name, value in vars(result).items():
                log.add_scalar(f"ppo/{name}", value, learner.steps)
            report(progress)
            if number in keep:
                name = f"stage-{learner.steps:010d}.pt"
                save_policy(folder / name, learner.policy, config, seed, learner.steps, origin)
    final = folder / "final.pt"
    save_policy(final, learner.policy, config, seed, learner.steps, origin)
    return final
