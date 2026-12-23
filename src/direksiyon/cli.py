"""Command line of the project."""

from typing import Annotated

import typer

from direksiyon import __version__, provenance
from direksiyon.bench import simulator_speed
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
