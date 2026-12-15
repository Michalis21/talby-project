"""Guards the worker's function decorators: a helper once landed between @contextmanager and
speech_stream, which silently turned the real microphone stream into a plain function."""
import ast
from pathlib import Path

TREE = ast.parse((Path(__file__).resolve().parents[1] / "worker.py").read_text(encoding="utf-8"))
FUNCS = {node.name: node for node in ast.walk(TREE) if isinstance(node, ast.FunctionDef)}


def decorated(name):
    return [getattr(d, "id", getattr(d, "attr", "")) for d in FUNCS[name].decorator_list]


def test_speech_stream_is_a_context_manager():
    assert "contextmanager" in decorated("speech_stream")


def test_compare_inputs_runs_directly():
    assert decorated("compare_inputs") == []
    assert not any(isinstance(n, (ast.Yield, ast.YieldFrom)) for n in ast.walk(FUNCS["compare_inputs"]))


def test_every_context_manager_yields():
    for name, node in FUNCS.items():
        if "contextmanager" in decorated(name):
            assert any(isinstance(n, (ast.Yield, ast.YieldFrom)) for n in ast.walk(node)), name
