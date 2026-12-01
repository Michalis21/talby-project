"""Operator-side change inventory for an assigned OpenHands sandbox."""

import json
import os
from pathlib import PureWindowsPath
from urllib.parse import urlsplit

from openhands.sdk.workspace import RemoteWorkspace


def changed_files(origin: str, session_key: str) -> dict:
    target = urlsplit(origin)
    if (target.scheme != "https" or not target.hostname or target.username is not None
            or target.password is not None or target.query or target.fragment or target.path not in ("", "/")):
        raise ValueError("Configure the HTTPS origin of the assigned Agent Server.")
    if not session_key.strip():
        raise ValueError("Configure the session credential for the assigned sandbox.")
    workspace = RemoteWorkspace(host=origin.rstrip("/"), api_key=session_key, working_dir="/workspace")
    try:
        changes = workspace.git_changes("/workspace")
        files = []
        for change in changes[:200]:
            name = change.path.as_posix()
            path = PureWindowsPath(name)
            if path.anchor or ".." in path.parts or any(ord(char) < 32 for char in name):
                raise ValueError("The worker returned an invalid repository path.")
            files.append({"path": name, "status": change.status.value})
        return {"files": files, "total": len(changes), "truncated": len(changes) > len(files)}
    finally:
        workspace.reset_client()


if __name__ == "__main__":
    print(json.dumps(changed_files(os.environ["TALBY_OPENHANDS_ORIGIN"], os.environ["TALBY_OPENHANDS_SESSION_KEY"])))
