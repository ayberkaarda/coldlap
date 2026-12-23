"""Command line of the project."""

from enum import StrEnum
from pathlib import Path
from typing import Annotated

import typer

from coldlap import __version__, provenance
from coldlap.bench import simulator_speed
from coldlap.compiled import Floats
from coldlap.evaluate.figures import drawing_sheet, failure_gallery, learning_curves, read_curve
from coldlap.evaluate.study import Entry, Study, run_study, table
from coldlap.export.golden import write_golden, write_policy_golden
from coldlap.export.site import export_site
from coldlap.learn import training
from coldlap.reference.drivers import baseline_driver
from coldlap.reference.times import ReferenceTimes
from coldlap.track import TrackSet
from coldlap.track.drawing import repair
from coldlap.track.generate import Split, generate
from coldlap.track.hand import drawings

app = typer.Typer(no_args_is_help=True, add_completion=False, pretty_exceptions_enable=False)


def _split(name: str | Split) -> Split:
    """Read the name of a split. Default values arrive here as they are."""
    if isinstance(name, Split):
        return name
    try:
        return Split[name.upper()]
    except KeyError as error:
        known = ", ".join(split.name.lower() for split in Split)
        raise typer.BadParameter(f"{name} is not one of {known}") from error


@app.callback()
def main() -> None:
    """Train, evaluate and export a policy that drives unseen tracks."""


@app.command()
def info() -> None:
    """Print the version and the record that results carry."""
    typer.echo(f"coldlap {__version__}")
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
    split: Annotated[Split, typer.Option(parser=_split)] = Split.TRAIN,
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


class Baseline(StrEnum):
    """Drivers to compare with that need no training."""

    PURSUIT = "pursuit"


@app.command()
def evaluate(
    policies: Annotated[
        list[Path] | None, typer.Argument(exists=True, dir_okay=False, help="One per seed.")
    ] = None,
    split: Annotated[Split, typer.Option(parser=_split)] = (Split.VALIDATION),
    tracks: Annotated[int, typer.Option(min=1)] = 200,
    references: Annotated[Path | None, typer.Option(help="File of the reference command.")] = None,
    baseline: Annotated[Baseline | None, typer.Option(help="Instead of policies.")] = None,
    name: Annotated[str, typer.Option(help="Name of the result.")] = "policies",
    output: Annotated[Path | None, typer.Option(help="JSON file for the result.")] = None,
    gallery: Annotated[
        Path | None, typer.Option(help="SVG file for the worst tracks, or for all drawings.")
    ] = None,
) -> None:
    """Drive one lap per track with every policy and summarise the results."""
    strokes: list[Floats] | None = None
    if split is Split.DRAWING:
        strokes, refused = drawings(tracks)
        repaired = [repair(stroke).track for stroke in strokes]
        chosen = TrackSet([track for track in repaired if track is not None])
        typer.echo(f"{refused} drawings before the last of these {tracks} were refused")
    else:
        chosen = TrackSet([generate(split, i) for i in range(tracks)])

    reference = None
    if references is not None:
        known = ReferenceTimes.model_validate_json(references.read_text(encoding="utf-8"))
        if known.split != split.name.lower():
            raise typer.BadParameter(f"the references belong to the split {known.split}")
        reference = known.array()[:tracks]

    if baseline is not None:
        entries = [Entry(0, baseline_driver(chosen.tracks), provenance.collect())]
        decisions = 0
    elif policies:
        stored = [training.load_policy(file) for file in policies]
        if len({(one.config.model_dump_json(), one.decisions) for one in stored}) > 1:
            raise typer.BadParameter("the policies were trained with different settings")
        entries = [
            Entry(
                one.seed,
                training.as_driver(one.policy, one.config.driving.hidden_inputs),
                one.origin,
            )
            for one in stored
        ]
        decisions = stored[0].decisions
    else:
        raise typer.BadParameter("name policies or a baseline")

    result = run_study(name, split.name.lower(), chosen, entries, decisions, reference)
    typer.echo(table([result]))
    if output is not None:
        output.write_text(result.model_dump_json(indent=1) + "\n", encoding="utf-8", newline="\n")
    if gallery is not None:
        picture = (
            failure_gallery(result, chosen.tracks)
            if strokes is None
            else drawing_sheet(result, strokes, chosen.tracks)
        )
        gallery.write_text(picture, encoding="utf-8", newline="\n")


@app.command()
def compare(
    results: Annotated[list[Path], typer.Argument(exists=True, dir_okay=False)],
    bands: Annotated[bool, typer.Option(help="Also show the results by difficulty.")] = False,
) -> None:
    """Print stored results as one Markdown table."""
    studies = [Study.model_validate_json(file.read_text(encoding="utf-8")) for file in results]
    if len({(one.tracks, one.all.tracks) for one in studies}) > 1:
        raise typer.BadParameter("the results belong to different sets of tracks")
    typer.echo(
        table(studies if bands else [one.model_copy(update={"bands": ()}) for one in studies])
    )


@app.command()
def curves(
    runs: Annotated[list[Path], typer.Argument(exists=True, file_okay=False)],
    output: Annotated[Path, typer.Option(help="SVG file.")],
) -> None:
    """Draw how the finishing rate grew during several trainings."""
    read = [read_curve(run) for run in runs]
    output.write_text(learning_curves(read), encoding="utf-8", newline="\n")


@app.command()
def reference(
    file: Annotated[Path, typer.Argument(help="JSON file for the lap times.")],
    split: Annotated[Split, typer.Option(parser=_split)],
    tracks: Annotated[int, typer.Option(min=1)] = 200,
    workers: Annotated[int, typer.Option(min=1, help="Processes.")] = 8,
) -> None:
    """Compute reference laps for a set of tracks."""
    # CasADi is a development dependency, so only this command needs it.
    from coldlap.reference.compute import reference_times  # noqa: PLC0415

    def report(done: int) -> None:
        if done % 50 == 0:
            typer.echo(f"{done} of {tracks}")

    result = reference_times(split, tracks, workers, report)
    file.write_text(result.model_dump_json(indent=1) + "\n", encoding="utf-8", newline="\n")
    found = sum(time is not None for time in result.times)
    first = sum(n == 1 for n in result.attempts)
    typer.echo(f"references       {found} of {tracks}, {first} with the first attempt")
    typer.echo(f"solver failures  {result.unsolved}")
    typer.echo(f"rejected laps    {result.rejected}")


@app.command()
def golden(
    folder: Annotated[Path, typer.Argument()] = Path("golden"),
    policy: Annotated[Path | None, typer.Option(help="Stored policy for the policy files.")] = None,
) -> None:
    """Write the vectors that keep the simulators in both languages equal."""
    write_golden(folder / "simulator.json")
    if policy is not None:
        write_policy_golden(folder, training.load_policy(policy))
    for file in sorted(folder.iterdir()):
        typer.echo(f"{file.name}  {file.stat().st_size:,} bytes")


@app.command()
def export(
    run: Annotated[Path, typer.Argument(help="Folder of a training.")],
    folder: Annotated[Path, typer.Argument()] = Path("playground/public/drive"),
    example: Annotated[list[int] | None, typer.Option(help="Validation track to show.")] = None,
    tracks: Annotated[int, typer.Option(help="Tracks for the finishing rates.")] = 500,
) -> None:
    """Write the policies and example tracks that the playground loads."""
    export_site(run, folder, example or [0], tracks)
