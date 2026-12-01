# Refuses to run the Python tests when the Talby folder contains a symbolic link or Windows
# junction pointing outside it (same rule as scripts/link-guard.cjs): copying or cleaning up
# such a link can delete what it points at.
import os
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SKIP = {"node_modules", ".git"}


def _is_link(path):
    if os.path.islink(path):
        return True
    isjunction = getattr(os.path, "isjunction", None)
    return bool(isjunction and isjunction(path))


def escaping_links(root=ROOT):
    root = Path(root).resolve()
    found = []
    stack = [root]
    while stack:
        current = stack.pop()
        try:
            entries = list(os.scandir(current))
        except OSError:
            continue
        for entry in entries:
            path = Path(entry.path)
            if _is_link(path):
                try:
                    target = path.resolve(strict=False)
                except OSError:
                    target = None
                if target is None or not (target == root or root in target.parents):
                    found.append(f"{path.relative_to(root)} -> {target}")
                continue
            if current == root and entry.name in SKIP:
                continue
            if entry.is_dir(follow_symlinks=False):
                stack.append(path)
    return found


def pytest_configure(config):
    found = escaping_links()
    if found:
        pytest.exit(
            "Stopped: the Talby folder contains links that point outside it. Remove them first:\n  "
            + "\n  ".join(found),
            returncode=1,
        )
