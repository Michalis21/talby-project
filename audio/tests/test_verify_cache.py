import hashlib, os, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import pytest
import quality


def make(root, data=b"model-bytes"):
    (root / "m.bin").write_bytes(data)
    return [{"file": "m.bin", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}]


def count_digests(monkeypatch):
    calls = []
    real = quality.digest
    monkeypatch.setattr(quality, "digest", lambda f: (calls.append(f), real(f))[1])
    return calls


def test_second_launch_skips_hashing_unchanged_files(tmp_path, monkeypatch):
    root = tmp_path / "r"; root.mkdir()
    files = make(root); cache = tmp_path / "verified.json"
    calls = count_digests(monkeypatch)
    quality.verified_files(root, files, cache=cache)
    quality.verified_files(root, files, cache=cache)
    assert len(calls) == 1


def test_changed_file_is_hashed_again_and_rejected(tmp_path, monkeypatch):
    root = tmp_path / "r"; root.mkdir()
    files = make(root); cache = tmp_path / "verified.json"
    quality.verified_files(root, files, cache=cache)
    (root / "m.bin").write_bytes(b"tampered-bytes")  # same size, new mtime
    with pytest.raises(ValueError):
        quality.verified_files(root, files, cache=cache)


def test_failed_check_is_never_cached(tmp_path):
    root = tmp_path / "r"; root.mkdir()
    files = make(root); files[0]["sha256"] = "0" * 64; cache = tmp_path / "verified.json"
    for _ in range(2):
        with pytest.raises(ValueError):
            quality.verified_files(root, files, cache=cache)


def test_corrupt_cache_falls_back_to_full_check(tmp_path, monkeypatch):
    root = tmp_path / "r"; root.mkdir()
    files = make(root); cache = tmp_path / "verified.json"
    cache.write_text("{not json")
    calls = count_digests(monkeypatch)
    quality.verified_files(root, files, cache=cache)
    assert len(calls) == 1


def test_manifest_digest_change_invalidates_entry(tmp_path, monkeypatch):
    root = tmp_path / "r"; root.mkdir()
    files = make(root); cache = tmp_path / "verified.json"
    quality.verified_files(root, files, cache=cache)
    files2 = [{**files[0], "sha256": "1" * 64}]
    with pytest.raises(ValueError):
        quality.verified_files(root, files2, cache=cache)


def test_no_cache_argument_keeps_old_behavior(tmp_path, monkeypatch):
    root = tmp_path / "r"; root.mkdir()
    files = make(root)
    calls = count_digests(monkeypatch)
    quality.verified_files(root, files); quality.verified_files(root, files)
    assert len(calls) == 2


def test_runtime_dlls_are_always_hashed_again(tmp_path, monkeypatch):
    # Executable code is never trusted on file identity alone (voice thread review).
    root = tmp_path / "r"; root.mkdir()
    data = b"runtime-library"
    (root / "cublas.dll").write_bytes(data)
    files = [{"file": "cublas.dll", "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}]
    cache = tmp_path / "verified.json"
    calls = count_digests(monkeypatch)
    quality.verified_files(root, files, True, cache=cache)
    quality.verified_files(root, files, True, cache=cache)
    assert len(calls) == 2
    assert not cache.exists() or "cublas" not in cache.read_text()
