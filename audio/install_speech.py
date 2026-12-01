"""Extract only pinned NVIDIA runtime members into an explicit local directory.

No network, package installation, registry or global PATH modification occurs.
The calling installer downloads the official wheel and the shipped manifest.
"""
from platform_support import prepare_platform
prepare_platform()
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import stat
from uuid import uuid4
import zipfile

from quality import GPU_MANIFEST_SHA256, digest, trusted_manifest


def capabilities(backend=None):
    """Hardware/precision preflight only; this never asserts DLL/model readiness."""
    try:
        if backend is None:
            import ctranslate2 as backend
        count = max(0, min(64, int(backend.get_cuda_device_count())))
        if not count:
            return {"cudaDevices": 0, "supported": False, "reason": "gpu-unavailable", "readinessVerified": False}
        precision = backend.get_supported_compute_types("cuda")
        supported = bool({"float16", "int8_float16"}.intersection(precision))
        return {"cudaDevices": count, "supported": supported,
                "reason": "gpu-detected" if supported else "gpu-precision-unavailable", "readinessVerified": False}
    except Exception:
        return {"cudaDevices": 0, "supported": False, "reason": "gpu-probe-unavailable", "readinessVerified": False}


def regular_directory(path):
    if path.is_symlink() or getattr(path.lstat(), "st_file_attributes", 0) & 1024 or not path.is_dir():
        raise ValueError("Linked runtime destinations are not allowed.")


def destination(root, relative):
    name = PurePosixPath(relative)
    if name.is_absolute() or any(part in ("", ".", "..") or ":" in part or "\\" in part for part in name.parts):
        raise ValueError("Invalid runtime member path.")
    current = root
    for part in name.parts[:-1]:
        current = current / part
        if current.exists():
            regular_directory(current)
        else:
            current.mkdir()
            regular_directory(current)
    target = current / name.name
    if target.exists() or target.is_symlink():
        info = target.lstat()
        if not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 1024:
            raise ValueError("Only regular known runtime files can be repaired.")
    if root.resolve() not in target.resolve().parents:
        raise ValueError("Runtime member escaped the selected destination.")
    return target


def install(manifest_file, archive_file, root, package_id):
    manifest = trusted_manifest(manifest_file, GPU_MANIFEST_SHA256)
    package = next((item for item in manifest["packages"] if item["id"] == package_id), None)
    if package is None:
        raise ValueError("Unknown speech runtime package.")
    archive_file = Path(archive_file)
    if archive_file.is_symlink() or not archive_file.is_file() or archive_file.stat().st_size != package["bytes"] or digest(archive_file) != package["sha256"]:
        raise ValueError("Speech runtime archive integrity failed.")
    root = Path(root).absolute()
    root.mkdir(parents=True, exist_ok=True)
    regular_directory(root)
    results = []
    with zipfile.ZipFile(archive_file) as archive:
        entries = {}
        for item in archive.infolist():
            relative = PurePosixPath(item.filename)
            if relative.is_absolute() or any(part in ("", ".", "..") or ":" in part or "\\" in part for part in relative.parts):
                raise ValueError("Unsafe runtime archive entry.")
            if item.filename.casefold() in entries or stat.S_ISLNK(item.external_attr >> 16):
                raise ValueError("Ambiguous or linked runtime archive entry.")
            entries[item.filename.casefold()] = item
        # Validate every selected member before making the first change.
        for member in package["members"]:
            item = entries.get(member["archivePath"].casefold())
            if item is None or item.filename != member["archivePath"] or item.is_dir() or item.file_size != member["bytes"]:
                raise ValueError("Missing or malformed pinned runtime member.")
        for member in package["members"]:
            target = destination(root, member["file"])
            if target.is_file() and target.stat().st_size == member["bytes"] and digest(target) == member["sha256"]:
                results.append(member["file"])
                continue
            temp = target.with_name(target.name + ".talby-" + str(uuid4()) + ".tmp")
            try:
                written = 0
                hasher = hashlib.sha256()
                with archive.open(member["archivePath"]) as incoming, temp.open("xb") as outgoing:
                    while block := incoming.read(1024 * 1024):
                        written += len(block)
                        if written > member["bytes"]:
                            raise ValueError("Runtime member exceeds its pinned size.")
                        hasher.update(block)
                        outgoing.write(block)
                if written != member["bytes"] or hasher.hexdigest() != member["sha256"]:
                    raise ValueError("Runtime member digest failed.")
                destination(root, member["file"])
                os.replace(temp, target)
                if target.stat().st_size != member["bytes"] or digest(target) != member["sha256"]:
                    raise ValueError("Runtime installation could not be verified.")
                results.append(member["file"])
            finally:
                if temp.exists():
                    temp.unlink()
    return {"installed": True, "package": package_id, "files": results}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--capabilities", action="store_true")
    parser.add_argument("--gpu-manifest")
    parser.add_argument("--archive")
    parser.add_argument("--destination")
    parser.add_argument("--package")
    args = parser.parse_args()
    if args.capabilities:
        if any((args.gpu_manifest, args.archive, args.destination, args.package)):
            parser.error("Choose hardware preflight or runtime installation.")
        print(json.dumps(capabilities()), flush=True)
        return
    if not all((args.gpu_manifest, args.archive, args.destination, args.package)):
        parser.error("Provide the pinned archive, manifest, package and selected destination.")
    try:
        result = install(args.gpu_manifest, args.archive, args.destination, args.package)
        print(json.dumps(result), flush=True)
    except Exception:
        # Filenames, local paths and traceback internals are not a UI contract.
        print(json.dumps({"installed": False, "error": "The local speech runtime did not pass installation verification."}), flush=True)
        raise SystemExit(1)


if __name__ == "__main__":
    main()
