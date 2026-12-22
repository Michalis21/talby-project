"""Download and verify Talby's natural voice (129 MB, optional).

One release archive, pinned by address, size and SHA-256 in voice-natural-manifest.json, which is itself pinned below.
Only the listed files are unpacked, each checked before it is moved into place, and the archive is deleted afterwards.
A dropped connection continues where it stopped, exactly like the speech model (install_model.py).

  python install_voice.py --destination DIR [--progress]
"""
from platform_support import prepare_platform
prepare_platform()
import argparse
import hashlib
import json
import os
import shutil
import tarfile
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit
from urllib.request import urlopen

from install_model import CHUNK, DISK_MARGIN, ChecksumFailed, DiskFull, already_valid, classify, fetch, partial_path, regular_directory, ssl_context
from quality import trusted_manifest, verified_files

MANIFEST = Path(__file__).parent / "voice-natural-manifest.json"
MANIFEST_SHA256 = "3b2429093cd92c8c4b4e60ca76209f99d0ab9ccc3811138fd2eaf57da050f3bb"
ALLOWED_HOSTS = {"github.com"}


def checked(manifest):
    archive, files = manifest.get("archive") or {}, manifest.get("files") or []
    url = urlsplit(archive.get("url", ""))
    if manifest.get("schema") != 1 or not files:
        raise ValueError("Unsupported voice manifest.")
    if url.scheme != "https" or url.hostname not in ALLOWED_HOSTS or url.username or url.password or url.port or manifest["revision"] not in url.path:
        raise ValueError("Invalid voice download source.")
    names = [item["file"] for item in files] + [archive["folder"]]
    if len({n.casefold() for n in names}) != len(names) or any(len(PurePosixPath(n).parts) != 1 or n in (".", "..") or ":" in n or "\\" in n for n in names):
        raise ValueError("Invalid voice file name.")
    if any(not isinstance(i["bytes"], int) or i["bytes"] < 1 or len(i["sha256"]) != 64 for i in [archive, *files]):
        raise ValueError("Invalid voice file identity.")
    return archive, files


def unpack(package, folder, files, root):
    """Streams the wanted files out of the archive. Nothing else in it is ever written to the disk."""
    wanted = {f"{folder}/{item['file']}": item for item in files}
    with tarfile.open(package, "r|bz2") as tar:
        for member in tar:
            item = wanted.get(member.name.removeprefix("./"))
            if not item or not member.isreg():
                continue
            wanted.pop(member.name.removeprefix("./"))
            target, hasher, size = root / item["file"], hashlib.sha256(), 0
            temp = partial_path(target)
            if temp.is_symlink():
                temp.unlink()
            with tar.extractfile(member) as incoming, temp.open("wb") as outgoing:
                while (block := incoming.read(CHUNK)) and size <= item["bytes"]:
                    size += len(block)
                    hasher.update(block)
                    outgoing.write(block)
            if size != item["bytes"] or hasher.hexdigest() != item["sha256"]:
                temp.unlink()
                raise ChecksumFailed("A voice file failed its check.")
            os.replace(temp, target)
    if wanted:
        raise ChecksumFailed("The voice download is incomplete.")


def install(destination, manifest_file=MANIFEST, expected=MANIFEST_SHA256, opener=None, progress=None):
    manifest = trusted_manifest(manifest_file, expected)
    archive, files = checked(manifest)
    root = regular_directory(Path(destination).absolute())
    downloaded = []
    if not all(already_valid(root / item["file"], item) for item in files):
        need = archive["bytes"] + sum(item["bytes"] for item in files)
        package = root / "voice.tar.bz2"
        if shutil.disk_usage(root).free < need + DISK_MARGIN:
            raise DiskFull(28, "Not enough free disk space for the voice.")
        if opener is None:
            context = ssl_context()
            opener = lambda request: urlopen(request, timeout=60, context=context)
        source = {**archive, "file": package.name}
        if not already_valid(package, source):
            fetch(source, package, opener, progress or (lambda name, received, total: None))
        try:
            unpack(package, archive["folder"], files, root)
        finally:
            package.unlink(missing_ok=True)
        downloaded = [item["file"] for item in files]
    verified_files(root, files)
    return {"installed": True, "model": manifest["model"], "revision": manifest["revision"], "downloaded": downloaded}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--destination", required=True)
    parser.add_argument("--progress", action="store_true", help="Emit JSON progress lines.")
    args = parser.parse_args()
    last = [-1]

    def progress(name, received, total):
        step = received * 100 // total
        if args.progress and last[0] != step:
            last[0] = step
            print(json.dumps({"event": "progress", "file": name, "received": received, "total": total}), flush=True)

    try:
        print(json.dumps(install(args.destination, progress=progress)), flush=True)
    except Exception as error:
        print(json.dumps({"installed": False, "code": classify(error), "error": "The natural voice did not pass download verification."}), flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
