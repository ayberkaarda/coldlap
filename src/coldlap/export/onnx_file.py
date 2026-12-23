"""The policy as an ONNX file that explains itself."""

import json
import logging
import warnings
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
import torch

from coldlap.compiled import Floats
from coldlap.learn.driving import input_mask
from coldlap.learn.training import StoredPolicy
from coldlap.sim import observation

FORMAT = "1"
OPSET = 20
TOLERANCE = 1e-5
"""Largest allowed difference between PyTorch and ONNX Runtime for an action."""


class _Exported(torch.nn.Module):
    """Policy with its input mask, so that nobody has to know about hidden inputs."""

    mask: torch.Tensor

    def __init__(self, stored: StoredPolicy) -> None:
        super().__init__()
        self.policy = stored.policy
        mask = input_mask(stored.config.driving.hidden_inputs)
        self.register_buffer("mask", torch.from_numpy(mask.astype(np.float32)))

    def forward(self, seen: torch.Tensor) -> torch.Tensor:
        action: torch.Tensor = self.policy(seen * self.mask)
        return action


def sample_observations(count: int, seed: int = 0) -> Floats:
    """Observations that cover the usual range of every input and go a little beyond."""
    random = np.random.default_rng(seed)
    result = np.empty((count, observation.SIZE), dtype=np.float32)
    for i, name in enumerate(observation.NAMES):
        low, high = {
            "distance": (0.0, 42.0),
            "curvature": (-0.18, 0.18),
            "half": (1.8, 5.2),
            "speed": (0.0, 30.0),
            "steer": (-0.5, 0.5),
            "slip": (0.0, 1.0),
        }[name.split("_")[0]]
        result[:, i] = random.uniform(low, high, count)
    return result  # type: ignore[return-value]


def _strip_notes(proto: onnx.ModelProto) -> None:
    """Remove the notes of the exporter. They hold source lines and paths of this computer."""
    graph = proto.graph
    parts = (*graph.node, *graph.input, *graph.output, *graph.value_info, *graph.initializer)
    for part in (graph, *parts):
        part.doc_string = ""
        del part.metadata_props[:]
    proto.doc_string = ""


def export_policy(stored: StoredPolicy, path: Path) -> None:
    """Write the policy and compare it with the original on 1,000 observations."""
    model = _Exported(stored).eval()
    logging.getLogger("torch.onnx").setLevel(logging.ERROR)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        program = torch.onnx.export(
            model,
            (torch.zeros(2, observation.SIZE),),
            input_names=["observation"],
            output_names=["action"],
            dynamic_shapes={"seen": {0: torch.export.Dim("cars", min=1)}},
            opset_version=OPSET,
            dynamo=True,
            verbose=False,
        )
    if program is None:
        raise RuntimeError("PyTorch returned no ONNX program")
    proto = program.model_proto
    _strip_notes(proto)
    onnx.helper.set_model_props(
        proto,
        {
            "coldlap.format": FORMAT,
            "coldlap.inputs": json.dumps(observation.NAMES),
            "coldlap.outputs": json.dumps(["steering", "pedal"]),
            "coldlap.decisions": str(stored.decisions),
            "coldlap.seed": str(stored.seed),
            "coldlap.commit": stored.origin.commit or "unknown",
        },
    )
    onnx.checker.check_model(proto, full_check=True)
    path.write_bytes(proto.SerializeToString())

    seen = sample_observations(1000)
    with torch.no_grad():
        expected = model(torch.from_numpy(seen)).numpy()
    difference = float(np.abs(run_file(path, seen) - expected).max())
    if difference > TOLERANCE:
        path.unlink()
        raise RuntimeError(f"ONNX Runtime differs from PyTorch by {difference:.1e}")


def run_file(path: Path, seen: Floats) -> Floats:
    """Actions of an exported policy."""
    session = onnxruntime.InferenceSession(path, providers=["CPUExecutionProvider"])
    actions: Floats = session.run(["action"], {"observation": seen.astype(np.float32)})[0]
    return actions
