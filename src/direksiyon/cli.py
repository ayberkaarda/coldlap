"""Command line of the project."""

from pathlib import Path
from typing import Annotated

import numpy as np
import typer

from direksiyon import __version__, provenance
from direksiyon.bench import simulator_speed
from direksiyon.evaluate.laps import drive_laps
from direksiyon.learn import training
from direksiyon.track import TrackSet
from direksiyon.track.generate import Split, generate

app = typer.Typer(no_args_is_help=True, add_completion=False, pretty_exceptions_enable=False)


@app.callback()
def main() -> None:
    """Train, evaluate and export a policy that drives unseen tracks."""


@app.command()
def info() -> None:
    """Print the version and the record that results carry."""
    typer.echo(f"direksiyon {__version__}")
    typer.echo(provenance.collect().model_dump_json(indent=2))


@app.command()
def bench(
    threads: Annotated[int, typer.Option(min=1, help="Threads of the simulator.")] = 12,
    seconds: Annotated[float, typer.Option(min=0.1, help="Duration of the measurement.")] = 10.0,
) -> None:
    """Measure how many cars the simulator steps per second."""
    typer.echo(simulator_speed(threads, seconds).model_dump_json(indent=2))


@app.command()
def track(
    index: Annotated[int, typer.Argument(min=0, help="Number of the track.")],
    split: Annotated[Split, typer.Option(parser=lambda name: Split[name.upper()])] = Split.TRAIN,
    level: Annotated[float | None, typer.Option(min=0.0, max=1.0)] = None,
) -> None:
    """Describe a generated track."""
    made = generate(split, index, level)
    typer.echo(f"length      {made.length:8.1f} m")
    typer.echo(f"difficulty  {made.difficulty:8.1f}")
    typer.echo(f"min radius  {1.0 / abs(made.curvature).max():8.1f} m")
    typer.echo(f"half-width  {made.half_width.min():8.1f} m to {made.half_width.max():.1f} m")


@app.command()
def train(
    config: Annotated[Path, typer.Argument(exists=True, dir_okay=False, help="TOML settings.")],
    folder: Annotated[Path, typer.Option(help="New folder for policies and logs.")],
    seed: Annotated[int, typer.Option(min=0)] = 1,
    threads: Annotated[int, typer.Option(min=1)] = 2,
) -> None:
    """Train a policy."""

    def report(progress: training.Progress) -> None:
        if progress.validation is not None:
            typer.echo(
                f"{progress.minutes:7.1f} min  {progress.decisions:>12,} decisions"
                f"  reward {progress.reward:6.3f}  no failure {progress.unfailed:4.0%}"
                f"  tracks open {progress.open:4.0%}  validation {progress.validation:6.1%}"
            )

    typer.echo(training.train(training.load_config(config), seed, folder, threads, report))


@app.command()
def evaluate(
    policy: Annotated[Path, typer.Argument(exists=True, dir_okay=False)],
    tracks: Annotated[int, typer.Option(min=1)] = 200,
    level: Annotated[float | None, typer.Option(min=0.0, max=1.0)] = None,
) -> None:
    """Drive one lap on each validation track."""
    stored = training.load_policy(policy)
    driver = training.as_driver(stored.policy, stored.config.driving.hidden_inputs)
    chosen = TrackSet([generate(Split.VALIDATION, i, level) for i in range(tracks)])
    laps = drive_laps(chosen, driver)
    typer.echo(f"finished    {laps.finishing_rate:7.1%} of {tracks} tracks")
    if laps.finished.any():
        speed = chosen.length[laps.finished] / laps.time[laps.finished]
        typer.echo(f"mean speed  {float(np.median(speed)):7.2f} m/s (median of the finished laps)")
