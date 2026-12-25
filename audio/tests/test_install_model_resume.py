"""Resumable, verified speech model download (no network: a fake opener serves bytes)."""
import hashlib
import io
import json
from urllib.error import HTTPError, URLError

import pytest

import install_model as im

DATA = bytes(range(256)) * 9000  # ~2.3 MB


def item():
    return {"file": "model.bin", "bytes": len(DATA), "sha256": hashlib.sha256(DATA).hexdigest(),
            "url": "https://huggingface.co/x/resolve/rev/model.bin"}


class Response(io.BytesIO):
    def __init__(self, body, status=200, headers=None):
        super().__init__(body)
        self.status = status
        self.headers = headers or {}

    def getcode(self):
        return self.status


def server(cut_after=None, honour_range=True, calls=None):
    def opener(request):
        rng = request.get_header("Range")
        if calls is not None:
            calls.append(rng)
        start = int(rng.split("=")[1].rstrip("-")) if (rng and honour_range) else 0
        body = DATA[start:]
        if cut_after is not None:
            body = body[:cut_after]
        if start:
            return Response(body, 206, {"Content-Range": "bytes %d-%d/%d" % (start, len(DATA) - 1, len(DATA))})
        return Response(body, 200)
    return opener


def test_interrupted_download_keeps_its_part_and_resumes(tmp_path):
    target, seen = tmp_path / "model.bin", []
    with pytest.raises(ConnectionError):
        im.fetch(item(), target, server(cut_after=1_000_000), lambda n, r, t: None)
    part = im.partial_path(target)
    assert part.stat().st_size == 1_000_000 and not target.exists()
    calls = []
    im.fetch(item(), target, server(calls=calls), lambda n, r, t: seen.append(r))
    assert calls == ["bytes=1000000-"]
    assert target.read_bytes() == DATA and not part.exists()
    assert seen[0] == 1_000_000 and seen[-1] == len(DATA)


def test_a_server_that_ignores_range_restarts_the_file_cleanly(tmp_path):
    target = tmp_path / "model.bin"
    im.partial_path(target).write_bytes(DATA[:500_000])
    im.fetch(item(), target, server(honour_range=False), lambda *a: None)
    assert target.read_bytes() == DATA


def test_a_corrupt_download_is_deleted_and_reported_as_checksum(tmp_path):
    target = tmp_path / "model.bin"
    bad = dict(item(), sha256="0" * 64)
    with pytest.raises(im.ChecksumFailed) as caught:
        im.fetch(bad, target, server(), lambda *a: None)
    assert im.classify(caught.value) == "checksum"
    assert not target.exists() and not im.partial_path(target).exists()


def test_a_stale_part_rejected_with_416_starts_over_once(tmp_path):
    target, calls = tmp_path / "model.bin", []
    im.partial_path(target).write_bytes(DATA[:100])

    def opener(request):
        calls.append(request.get_header("Range"))
        if request.get_header("Range"):
            raise HTTPError(request.full_url, 416, "Range Not Satisfiable", {}, None)
        return Response(DATA)
    im.fetch(item(), target, opener, lambda *a: None)
    assert calls == ["bytes=100-", None] and target.read_bytes() == DATA


def test_not_enough_disk_space_is_refused_before_downloading(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(im.shutil, "disk_usage", lambda p: type("U", (), {"free": 10})())
    with pytest.raises(im.DiskFull) as caught:
        im.fetch(item(), tmp_path / "model.bin", server(calls=calls), lambda *a: None)
    assert calls == [] and im.classify(caught.value) == "disk"


def test_errors_are_classified_without_paths():
    assert im.classify(URLError("offline")) == "network"
    assert im.classify(TimeoutError()) == "network"
    assert im.classify(ValueError("x")) == "other"


SMALL = DATA[::-1][:1_000_000]  # stands for Talby's smaller copy


def two_copies(tmp_path):
    def entry(body, url):
        return {"bytes": len(body), "sha256": hashlib.sha256(body).hexdigest(), "url": url}
    small = entry(SMALL, "https://github.com/Michalis21/talby-project/releases/download/tag/model.bin")
    manifest = {"schema": 1, "model": "x", "revision": "rev", "files": [
        {"file": "model.bin", **small, "original": entry(DATA, "https://huggingface.co/x/resolve/rev/model.bin")}]}
    path = tmp_path / "m.json"
    path.write_bytes(json.dumps(manifest).encode())
    return path, hashlib.sha256(path.read_bytes()).hexdigest()


def sources(small=SMALL, asked=None):
    def opener(request):
        if asked is not None:
            asked.append(request.host)
        if request.host != "github.com":
            return Response(DATA)
        if isinstance(small, Exception):
            raise small
        return Response(small)
    return opener


@pytest.mark.parametrize("broken", [HTTPError("u", 404, "gone", {}, None), URLError("blocked"), b"x" * len(SMALL)])
def test_a_missing_or_wrong_small_copy_falls_back_to_the_original(tmp_path, broken):
    manifest, pin = two_copies(tmp_path)
    im.install(tmp_path / "models", manifest, pin, sources(broken))
    assert (tmp_path / "models" / "model.bin").read_bytes() == DATA
    assert not list((tmp_path / "models").glob("*.part"))
    asked = []
    assert im.install(tmp_path / "models", manifest, pin, sources(asked=asked))["downloaded"] == [] and not asked


def test_the_small_copy_is_used_when_it_is_right_and_a_dropped_line_resumes_it(tmp_path):
    manifest, pin = two_copies(tmp_path)
    with pytest.raises(ConnectionError):
        im.install(tmp_path / "models", manifest, pin, sources(SMALL[:400_000]))
    assert im.partial_path(tmp_path / "models" / "model.bin").stat().st_size == 400_000
    asked = []
    im.install(tmp_path / "models", manifest, pin, sources(SMALL, asked))
    assert (tmp_path / "models" / "model.bin").read_bytes() == SMALL and asked == ["github.com"]
