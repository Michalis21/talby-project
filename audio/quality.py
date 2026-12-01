"""Optional, publisher-pinned local GPU speech assets.

The model is never selected merely because files exist or CUDA is discoverable.
Both shipped manifests and every asset are verified before any DLL is loaded;
genuine encoder/decoder warmup must finish. Failure leaves standard local voice.
"""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import stat

from inference import LocalWhisper, failure_category

MODEL_MANIFEST_SHA256 = "aa05058e94d533870d0689bc69bce893f74f2233ce3501b036c253af0d7383cf"
GPU_MANIFEST_SHA256 = "80087069ef3e93e59799de401e9430211bf26af1d74b98b33aae9af431d3948b"


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


# Code that gets loaded into the process is always hashed again: a same-user
# attacker could overwrite a DLL in place and restore its timestamps, which keeps
# the file identity. Only data files (model weights, vocabularies) are cached.
ALWAYS_HASH = frozenset({".dll", ".exe", ".pyd", ".so"})


def _identity(file):
    info = file.stat()
    return [info.st_size, info.st_mtime_ns, getattr(info, "st_ctime_ns", 0), info.st_ino, info.st_dev]


def _load_cache(cache):
    try:
        data = json.loads(Path(cache).read_text(encoding="utf-8"))
        return data if isinstance(data, dict) and data.get("v") == 1 and isinstance(data.get("ok"), dict) else {"v": 1, "ok": {}}
    except (OSError, ValueError):
        return {"v": 1, "ok": {}}


def _save_cache(cache, data):
    try:
        temp = Path(str(cache) + ".tmp")
        temp.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
        os.replace(temp, cache)
    except OSError:
        pass  # a missing cache only costs speed, never safety


def trusted_manifest(file, expected):
    file = Path(file)
    if file.is_symlink() or not file.is_file() or file.stat().st_size > 32768:
        raise ValueError("Invalid speech manifest.")
    content = file.read_bytes()
    if hashlib.sha256(content).hexdigest() != expected:
        raise ValueError("Speech manifest integrity failed.")
    return json.loads(content)


def verified_files(root, files, reject_extra_dlls=False, cache=None):
    """Hash every asset, or skip files whose last successful check still matches.

    The cache stores only successes, keyed by resolved path, and records the
    expected digest plus file identity (size, mtime, ctime, inode, device). Any
    difference means the file is hashed again. Link/junction, size and DLL-set
    checks always run. Executable files (ALWAYS_HASH) are never cached.
    """
    known = _load_cache(cache) if cache else None
    learned = False
    root = Path(root).absolute()
    if not root.is_dir() or root.is_symlink() or getattr(root.lstat(), "st_file_attributes", 0) & 1024:
        raise ValueError("Speech asset root is unavailable.")
    resolved_root = root.resolve()
    expected_dlls, directories = set(), set()
    for item in files:
        relative = PurePosixPath(item["file"])
        if relative.is_absolute() or any(part in ("", ".", "..") or ":" in part or "\\" in part for part in relative.parts):
            raise ValueError("Invalid speech asset path.")
        file = root.joinpath(*relative.parts)
        # Reject links/junctions before resolving, including intermediate dirs.
        for component in [file, *list(file.parents)[:len(relative.parts)]]:
            info = component.lstat()
            if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & 1024:
                raise ValueError("Linked speech assets are not loaded.")
        file = file.resolve()
        if resolved_root not in file.parents or not file.is_file() or file.stat().st_size != item["bytes"]:
            raise ValueError("Speech asset integrity failed.")
        key = str(file)
        cacheable = known is not None and file.suffix.casefold() not in ALWAYS_HASH
        seen = known["ok"].get(key) if cacheable else None
        if not (seen and seen.get("sha256") == item["sha256"] and seen.get("id") == _identity(file)):
            if digest(file) != item["sha256"]:
                raise ValueError("Speech asset integrity failed.")
            if cacheable:
                known["ok"][key] = {"sha256": item["sha256"], "id": _identity(file)}
                learned = True
        if file.suffix.casefold() == ".dll":
            expected_dlls.add(file)
            directories.add(file.parent)
    if reject_extra_dlls:
        for directory in directories:
            if {file.resolve() for file in directory.glob("*.dll")} != {file for file in expected_dlls if file.parent == directory}:
                raise ValueError("Unexpected speech runtime library.")
    if learned:
        _save_cache(cache, known)
    return sorted(directories)


class EnhancedWhisper:
    def __init__(self, model=None, model_manifest=None, runtime=None, runtime_manifest=None,
                 factory=None, capabilities=None, warmup=None, register=None, progress=None, cache=None):
        self.cache = cache
        self.paths = (model, model_manifest, runtime, runtime_manifest)
        self.factory, self.capabilities, self.warmup, self.register = factory, capabilities, warmup, register
        self.local = None
        self.engine = None
        self.handles = []
        self.prepared = False
        self.reason = "not-installed"
        self.progress = progress or (lambda stage: None)

    def prepare(self):
        if self.prepared:
            return self.engine
        self.prepared = True
        if not any(self.paths):
            return None
        if not all(self.paths):
            self.reason = "incomplete-configuration"
            return None
        model, model_manifest, runtime, runtime_manifest = self.paths
        try:
            model_info = trusted_manifest(model_manifest, MODEL_MANIFEST_SHA256)
            gpu_info = trusted_manifest(runtime_manifest, GPU_MANIFEST_SHA256)
            self.progress('verify-model')
            verified_files(model, model_info["files"], cache=self.cache)
            self.progress('verify-runtime')
            dll_dirs = verified_files(runtime, [file for package in gpu_info["packages"] for file in package["members"]], True, cache=self.cache)
            if self.register:
                self.handles = self.register(dll_dirs)
            else:
                if os.name != "nt" or not hasattr(os, "add_dll_directory"):
                    self.reason = "unsupported-gpu-runtime"
                    return None
                self.handles = [os.add_dll_directory(str(directory)) for directory in dll_dirs]
                # This worker's process only. No registry or global PATH write.
                os.environ["PATH"] = os.pathsep.join(str(directory) for directory in dll_dirs) + os.pathsep + os.environ.get("PATH", "")
            def warmup(engine):
                self.progress('warmup')
                return (self.warmup or LocalWhisper._warmup)(engine)
            self.progress('load-model')
            self.local = LocalWhisper(model, model, requested="cuda", factory=self.factory,
                                      capabilities=self.capabilities, warmup=warmup)
            self.engine = self.local.load()
            self.reason = None
        except (ValueError, FileNotFoundError, KeyError, TypeError, PermissionError):
            self.reason = "asset-integrity-unavailable"
        except Exception as error:
            self.reason = failure_category(error)
        return self.engine

    def disable(self, error):
        if self.engine is not None:
            LocalWhisper._release(self.engine)
        self.engine = None
        self.reason = failure_category(error)

    def metadata(self, standard):
        if self.engine is not None:
            return {**self.local.metadata, "quality": "enhanced", "model": "whisper-large-v3-turbo",
                    "wake_device": self.local.metadata.get("device"), "quality_reason": None}
        return {**standard, "quality": "standard", "model": "whisper-small", "quality_reason": self.reason}
