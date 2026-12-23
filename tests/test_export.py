import json
import struct
from pathlib import Path

import numpy as np
import onnx
import pytest

from coldlap import provenance
from coldlap.export.onnx_file import run_file
from coldlap.export.replay import FINISHED, HEADER, LEFT_ROAD, record_lap, write_replay
from coldlap.export.site import export_site
from coldlap.learn.policy import Policy
from coldlap.learn.training import TrainingConfig, save_policy
from coldlap.reference.drivers import baseline_driver
from coldlap.sim import observation
from coldlap.sim.batch import Fleet
from coldlap.track.generate import Split, generate

POLICY = Path("golden/policy.onnx")


def test_the_policy_file_explains_itself() -> None:
    model = onnx.load(POLICY)
    notes = {note.key: note.value for note in model.metadata_props}
    assert json.loads(notes["coldlap.inputs"]) == list(observation.NAMES)
    assert json.loads(notes["coldlap.outputs"]) == ["steering", "pedal"]


def test_the_policy_file_holds_no_paths_of_the_computer() -> None:
    content = POLICY.read_bytes()
    for part in (b".py", b"File ", b"coldlap\\", b"site-packages", b"Users", b"/home/"):
        assert part not in content


def test_the_stored_actions_are_those_of_the_policy() -> None:
    data = json.loads(Path("golden/policy.json").read_text(encoding="utf-8"))
    found = run_file(POLICY, np.array(data["observations"]))
    np.testing.assert_allclose(found, np.array(data["actions"]), rtol=0, atol=1e-5)


def test_a_replay_holds_the_track_and_the_lap(tmp_path: Path) -> None:
    track = generate(Split.TRAIN, 0, 0.3)
    file = tmp_path / "lap.bin"
    time = write_replay(file, track, baseline_driver([track]), 7)
    content = file.read_bytes()
    magic, _, ending, nodes, moments, decisions, interval, stored = HEADER.unpack_from(content)
    assert (magic, ending, nodes, decisions) == (b"CLRP", FINISHED, len(track), 7)
    assert stored == pytest.approx(time)
    assert (moments - 1) * interval == pytest.approx(time, abs=2 * interval)
    assert len(content) == HEADER.size + 4 * (3 * nodes + 8 * moments)
    assert struct.unpack_from("<f", content, len(content) - 4)[0] >= track.length - 0.1


def test_a_replay_ends_where_the_car_left_the_road() -> None:
    def straight_on(fleet: Fleet) -> np.ndarray:
        return np.tile([0.0, 1.0], (len(fleet.state), 1))

    data, ending, _ = record_lap(generate(Split.TRAIN, 0, 0.3), straight_on)
    assert ending == LEFT_ROAD
    assert 0.0 < data[-1, -1] < 200.0


def test_the_site_gets_every_stage_and_an_example(tmp_path: Path) -> None:
    run = tmp_path / "run"
    run.mkdir()
    config = TrainingConfig(decisions=100)
    ppo = config.ppo
    policy = Policy(observation.SIZE, 2, ppo.hidden, ppo.critic, ppo.bounds)
    origin = provenance.collect()
    for decisions in (0, 100):
        file = run / f"stage-{decisions:010d}.pt"
        save_policy(file, policy, config, 3, decisions, origin)
    export_site(run, tmp_path / "site", [0], 4)
    content = json.loads((tmp_path / "site/site.json").read_text(encoding="utf-8"))
    assert [stage["decisions"] for stage in content["stages"]] == [0, 100]
    assert all(0 <= stage["finished"] <= 4 for stage in content["stages"])
    files = [stage["file"] for stage in content["stages"]] + content["examples"]
    assert all((tmp_path / "site" / file).stat().st_size > 0 for file in files)
