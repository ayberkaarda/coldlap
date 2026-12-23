"""Everything that the playground loads: the stages of one training, and example tracks."""

import json
from collections.abc import Sequence
from pathlib import Path

from coldlap.evaluate.laps import drive_laps
from coldlap.export.onnx_file import export_policy
from coldlap.export.replay import write_replay
from coldlap.learn.training import as_driver, load_policy
from coldlap.reference.compute import NoReference, compute_reference
from coldlap.reference.drivers import tracking_driver
from coldlap.track import TrackSet
from coldlap.track.generate import Split, generate

FORMAT = 1


def export_site(run: Path, folder: Path, examples: Sequence[int], count: int) -> None:
    """Write the stages of a run and a reference lap for each example track.

    Finishing rates and examples come from the validation tracks. The test tracks stay unseen.
    """
    stages = sorted(run.glob("stage-*.pt"))
    if not stages:
        raise FileNotFoundError(f"No stored stages in {run}")
    folder.mkdir(parents=True, exist_ok=True)
    tracks = TrackSet([generate(Split.VALIDATION, i) for i in range(count)])
    listed: list[dict[str, object]] = []
    for number, file in enumerate(stages):
        stored = load_policy(file)
        name = f"stage-{number:02d}.onnx"
        export_policy(stored, folder / name)
        driver = as_driver(stored.policy, stored.config.driving.hidden_inputs)
        finished = int(drive_laps(tracks, driver).finished.sum())
        listed.append({"file": name, "decisions": stored.decisions, "finished": finished})

    names: list[str] = []
    for index in examples:
        track = generate(Split.VALIDATION, index)
        reference = compute_reference(track)
        if isinstance(reference, NoReference):
            raise RuntimeError(f"Validation track {index} has no reference")
        names.append(f"example-{index}.bin")
        write_replay(folder / names[-1], track, tracking_driver([reference.plan]), 0)

    content = {"format": FORMAT, "tracks": count, "stages": listed, "examples": names}
    text = json.dumps(content, indent=1) + "\n"
    (folder / "site.json").write_text(text, encoding="utf-8", newline="\n")
