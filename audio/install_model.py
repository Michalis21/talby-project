"""Download and verify a local speech model (faster-whisper-small, or its English-only version).

worker.py loads the standard model from --model-cache with local_files_only=True,
so a clean machine has no usable model until this step runs. Every file comes
from a pinned Hugging Face revision listed in speech-standard-manifest.json; the
manifest itself is pinned by SHA-256 below, like quality.py's manifests. Each
file is streamed to a temporary file, checked against its pinned size and
SHA-256, and only then moved into place. Files that already verify are kept, and
an interrupted download continues from where it stopped (HTTP Range) the next time,
so a dropped connection at 90% doesn't cost the whole 486 MB again.

No package installation, registry or global PATH change occurs. Errors are
reported without local paths or tracebacks.

  python install_model.py [--model english] [--destination DIR] [--verify-only]
"""
from platform_support import prepare_platform
prepare_platform()
import argparse
import hashlib
import json
import errno
import os
import shutil
import socket
from pathlib import Path, PurePosixPath
import stat
from urllib.parse import urlsplit
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from quality import digest, trusted_manifest, verified_files

STANDARD_MANIFEST_SHA256 = "c809fce123d038bd638bcc468e733c86de9354ac041acd15801802cf7b5857d8"
DEFAULT_MANIFEST = Path(__file__).parent / "speech-standard-manifest.json"
ENGLISH_MANIFEST_SHA256 = "df909bc271364469ec28f770dac94f0c748148157264796f9b6af37047d59aea"
MODELS = {"standard": (DEFAULT_MANIFEST, STANDARD_MANIFEST_SHA256),
          "english": (Path(__file__).parent / "speech-english-manifest.json", ENGLISH_MANIFEST_SHA256)}
MEANING_MANIFEST_SHA256 = "9f96b42ad8edbb90c4149257a4db6b030b45cc442504a3c3b68863f80fe9dae9"
MODELS["meaning"] = (Path(__file__).parent / "meaning-manifest.json", MEANING_MANIFEST_SHA256)
DEFAULT_DESTINATION = Path(__file__).parent / "models"  # worker.py's --model-cache default
ALLOWED_HOSTS = {"huggingface.co"}
RELEASES = "/Michalis21/talby-project/releases/download/"  # Talby's own smaller copies, still pinned by SHA-256
CHUNK = 1024 * 1024
DISK_MARGIN = 64 * 1024 * 1024


class DiskFull(OSError):
    pass


class ChecksumFailed(ValueError):
    pass


def classify(error):
    """Short reason code for the app; never a path or traceback."""
    if isinstance(error, DiskFull) or (isinstance(error, OSError) and getattr(error, "errno", None) == errno.ENOSPC):
        return "disk"
    if isinstance(error, ChecksumFailed):
        return "checksum"
    if isinstance(error, (URLError, socket.timeout, TimeoutError, ConnectionError)):
        return "network"
    return "other"


def ssl_context():
    # Use the Windows certificate store when available (corporate proxies).
    try:
        import ssl
        import truststore
        return truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    except Exception:
        return None


def checked_entries(manifest):
    if manifest.get("schema") != 1 or not manifest.get("files"):
        raise ValueError("Unsupported speech model manifest.")
    revision = manifest["revision"]
    names = set()
    for item in manifest["files"]:
        relative = PurePosixPath(item["file"])
        if len(relative.parts) != 1 or relative.name in ("", ".", "..") or ":" in item["file"] or "\\" in item["file"]:
            raise ValueError("Invalid speech model file name.")
        if relative.name.casefold() in names:
            raise ValueError("Duplicate speech model file.")
        names.add(relative.name.casefold())
        for source in (item, *([item["original"]] if "original" in item else [])):
            checked_source(source, revision)
    return manifest["files"]


def checked_source(source, revision):
    if not isinstance(source["bytes"], int) or source["bytes"] < 1 or len(source["sha256"]) != 64:
        raise ValueError("Invalid speech model identity.")
    url = urlsplit(source["url"])
    ours = url.hostname == "github.com" and url.path.startswith(RELEASES)
    pinned = url.hostname in ALLOWED_HOSTS and revision in url.path
    if url.scheme != "https" or url.username or url.password or url.port or ".." in url.path or not (ours or pinned):
        raise ValueError("Invalid speech model download source.")


def regular_directory(path):
    path.mkdir(parents=True, exist_ok=True)
    if path.is_symlink() or getattr(path.lstat(), "st_file_attributes", 0) & 1024 or not path.is_dir():
        raise ValueError("Linked model destinations are not allowed.")
    return path


def already_valid(target, item):
    if not target.exists() and not target.is_symlink():
        return False
    info = target.lstat()
    if not stat.S_ISREG(info.st_mode) or getattr(info, "st_file_attributes", 0) & 1024:
        raise ValueError("Only regular model files can be repaired.")
    return info.st_size == item["bytes"] and digest(target) == item["sha256"]


def partial_path(target, source=""):
    return target.with_name(target.name + source + ".talby-download.part")


def fetch(item, target, opener, progress):
    temp = partial_path(target, item.get("part", ""))
    written, hasher = 0, hashlib.sha256()
    if temp.exists() or temp.is_symlink():
        info = temp.lstat()
        if not stat.S_ISREG(info.st_mode) or getattr(info, "st_file_attributes", 0) & 1024 or info.st_size >= item["bytes"]:
            temp.unlink()
        else:
            with temp.open("rb") as existing:
                while block := existing.read(CHUNK):
                    hasher.update(block)
                    written += len(block)
    need = item["bytes"] - written
    if shutil.disk_usage(target.parent).free < need + DISK_MARGIN:
        raise DiskFull(errno.ENOSPC, "Not enough free disk space for the speech model.")
    headers = {"User-Agent": "talby-speech-setup"}
    if written:
        headers["Range"] = "bytes=%d-" % written
    request = Request(item["url"], headers=headers)
    try:
        incoming = opener(request)
    except HTTPError as error:
        if written and error.code == 416:  # the saved part no longer fits the file: start over once
            temp.unlink()
            return fetch(item, target, opener, progress)
        raise
    with incoming:
        status = getattr(incoming, "status", None) or (incoming.getcode() if hasattr(incoming, "getcode") else 200)
        content_range = (incoming.headers.get("Content-Range") or "") if getattr(incoming, "headers", None) else ""
        if written and not (status == 206 and content_range.startswith("bytes %d-" % written)):
            written, hasher = 0, hashlib.sha256()  # server ignored the range: start this file again
        progress(item["file"], written, item["bytes"])
        with temp.open("ab" if written else "wb") as outgoing:
            while block := incoming.read(CHUNK):
                written += len(block)
                if written > item["bytes"]:
                    outgoing.close()
                    temp.unlink()
                    raise ChecksumFailed("Model file exceeds its pinned size.")
                hasher.update(block)
                outgoing.write(block)
                progress(item["file"], written, item["bytes"])
    if written != item["bytes"]:
        raise ConnectionError("The download ended early.")  # keep the part file to resume
    if hasher.hexdigest() != item["sha256"]:
        temp.unlink()
        raise ChecksumFailed("Model file digest failed.")
    os.replace(temp, target)


def fetch_or_original(item, target, opener, progress):
    """Get the smaller copy; if it isn't there or isn't right, get the publisher's original. Returns what was saved."""
    original = item.get("original")
    try:
        fetch(item, target, opener, progress)
        return item
    except (HTTPError, ChecksumFailed, URLError) as error:
        # A dropped connection keeps the part file and resumes; only an unreachable or wrong copy falls back.
        if not original or (not isinstance(error, (HTTPError, ChecksumFailed)) and partial_path(target).exists()):
            raise
    partial_path(target).unlink(missing_ok=True)
    original = {**original, "file": item["file"], "part": ".original"}
    fetch(original, target, opener, progress)
    return original


def install(destination=DEFAULT_DESTINATION, manifest_file=DEFAULT_MANIFEST, expected=STANDARD_MANIFEST_SHA256,
            opener=None, verify_only=False, progress=None):
    manifest = trusted_manifest(manifest_file, expected)
    entries = checked_entries(manifest)
    root = regular_directory(Path(destination).absolute())
    progress = progress or (lambda name, received, total: None)
    if opener is None:
        context = ssl_context()
        opener = lambda request: urlopen(request, timeout=60, context=context)
    fetched, saved = [], []
    for item in entries:
        target = root / item["file"]
        # A PC that already has either copy keeps it.
        have = next((copy for copy in (item, item.get("original")) if copy and already_valid(target, {**copy, "file": item["file"]})), None)
        if not have:
            if verify_only:
                raise ValueError("Standard speech model is missing or damaged.")
            have = fetch_or_original(item, target, opener, progress)
            fetched.append(item["file"])
        saved.append({**have, "file": item["file"]})
    # Final pass with quality.py's own checks (links, junctions, size, digest).
    verified_files(root, saved)
    return {"installed": True, "model": manifest["model"], "revision": manifest["revision"],
            "downloaded": fetched, "files": [item["file"] for item in entries]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", choices=sorted(MODELS), default="standard")
    parser.add_argument("--destination", default=str(DEFAULT_DESTINATION))
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--progress", action="store_true", help="Emit JSON progress lines.")
    args = parser.parse_args()
    last = {}

    def progress(name, received, total):
        step = received * 100 // total
        if args.progress and last.get(name) != step:
            last[name] = step
            print(json.dumps({"event": "progress", "file": name, "received": received, "total": total}), flush=True)

    try:
        manifest_file, expected = MODELS[args.model]
        result = install(args.destination, manifest_file, expected, verify_only=args.verify_only, progress=progress)
        print(json.dumps(result), flush=True)
    except Exception as error:
        print(json.dumps({"installed": False, "code": classify(error),
                          "error": "The standard speech model did not pass download verification."}), flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
