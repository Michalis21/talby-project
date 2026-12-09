"""worker.py keeps all of its loop state in one long function, so a new local that reuses an
existing name silently replaces it (a display-only dict once replaced the wake audio buffer and
the worker crashed on every start). A name may be reset, but never to a different kind of container."""
import ast
from collections import defaultdict
from pathlib import Path


def test_main_never_reuses_a_state_name_for_another_kind():
    tree = ast.parse((Path(__file__).resolve().parents[1] / "worker.py").read_text(encoding="utf8"))
    main = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "main")
    kinds = defaultdict(set)
    for node in ast.walk(main):
        # Containers built once (deque, dict, list, set) are the shared loop state.
        if isinstance(node, ast.Assign) and isinstance(node.value, (ast.Dict, ast.List, ast.Set, ast.Call)):
            call = node.value.func.id if isinstance(node.value, ast.Call) and isinstance(node.value.func, ast.Name) else None
            if isinstance(node.value, ast.Call) and call not in ("deque", "dict", "set", "list"):
                continue
            for target in node.targets:
                if isinstance(target, ast.Name):
                    kinds[target.id].add(call or type(node.value).__name__)
    reused = sorted(f"{name}: {sorted(kind)}" for name, kind in kinds.items() if len(kind) > 1)
    assert not reused, f"main() reuses these names for a different kind of state: {reused}"
