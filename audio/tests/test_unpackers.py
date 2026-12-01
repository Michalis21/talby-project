import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile

import pytest

import install_speech

ENGINE = Path(__file__).resolve().parents[1]


def make_zip(path, entries):
    """entries: list of (name, bytes) or (ZipInfo, bytes)."""
    with zipfile.ZipFile(path, "w") as archive:
        for name, data in entries:
            archive.writestr(name, data)
    return path


def link(path, target, directory=False):
    """Windows needs Developer Mode or admin rights to create symlinks."""
    try:
        path.symlink_to(target, target_is_directory=directory)
    except OSError:
        pytest.skip("symlinks are not available to this user")


def symlink_entry(name, target=b"/etc/passwd"):
    info = zipfile.ZipInfo(name)
    info.external_attr = (0o120777) << 16
    return info, target


# ---------------------------------------------------------------- install_ai.py

def run_install_ai(archive, destination):
    return subprocess.run([sys.executable, "-I", str(ENGINE / "install_ai.py"), str(archive), str(destination)],
                          capture_output=True, text=True, timeout=60)


class TestInstallAI:
    def test_extracts_a_clean_archive(self, tmp_path):
        archive = make_zip(tmp_path / "rt.zip", [("bin/llama.dll", b"dll"), ("models/README.txt", b"hi")])
        result = run_install_ai(archive, tmp_path / "out")
        assert result.returncode == 0, result.stderr
        assert (tmp_path / "out/bin/llama.dll").read_bytes() == b"dll"
        assert "extracted safely" in result.stdout

    @pytest.mark.parametrize("entries", [
        [("ok.txt", b"1"), ("../escape.txt", b"x")],
        [("ok.txt", b"1"), ("bin/../../escape.txt", b"x")],
        [("ok.txt", b"1"), symlink_entry("link")],
        [(f"f{i}.txt", b"") for i in range(301)],
    ], ids=["parent", "nested-parent", "symlink", "too-many-entries"])
    def test_rejects_unsafe_archives_before_writing(self, tmp_path, entries):
        archive = make_zip(tmp_path / "rt.zip", entries)
        result = run_install_ai(archive, tmp_path / "out")
        assert result.returncode != 0
        assert list((tmp_path / "out").iterdir()) == []
        assert not (tmp_path / "escape.txt").exists()

    def test_rejects_absolute_entry(self, tmp_path):
        outside = tmp_path / "outside.txt"
        archive = make_zip(tmp_path / "rt.zip", [(str(outside), b"x")])
        result = run_install_ai(archive, tmp_path / "out")
        assert result.returncode != 0 and not outside.exists()

    def test_rejects_oversized_declared_contents(self, tmp_path):
        archive = tmp_path / "rt.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("big.bin", b"\0" * 500_000_001)
        result = run_install_ai(archive, tmp_path / "out")
        assert result.returncode != 0 and not (tmp_path / "out/big.bin").exists()


# ----------------------------------------------------------- install_speech.py

MEMBER = "nvidia/cublas/bin/cublas64_12.dll"
PAYLOAD = b"MZ" + bytes(range(256)) * 4


def sha(data):
    return hashlib.sha256(data).hexdigest()


@pytest.fixture
def package(tmp_path, monkeypatch):
    """A valid archive + manifest, with the pinned manifest hash pointed at the test manifest."""
    def build(entries=((MEMBER, PAYLOAD),), members=None):
        archive = make_zip(tmp_path / "wheel.whl", list(entries))
        members = members or [{"archivePath": MEMBER, "file": "cublas64_12.dll", "bytes": len(PAYLOAD), "sha256": sha(PAYLOAD)}]
        manifest = {"packages": [{"id": "cublas", "bytes": archive.stat().st_size, "sha256": sha(archive.read_bytes()), "members": members}]}
        content = json.dumps(manifest).encode()
        (tmp_path / "gpu.json").write_bytes(content)
        monkeypatch.setattr(install_speech, "GPU_MANIFEST_SHA256", sha(content))
        return tmp_path / "gpu.json", archive, tmp_path / "runtime"
    return build


class TestInstallSpeech:
    def test_installs_pinned_member(self, package):
        manifest, archive, root = package()
        result = install_speech.install(manifest, archive, root, "cublas")
        assert result == {"installed": True, "package": "cublas", "files": ["cublas64_12.dll"]}
        assert (root / "cublas64_12.dll").read_bytes() == PAYLOAD
        assert [p.name for p in root.iterdir()] == ["cublas64_12.dll"]  # no temp files left

    def test_reinstall_is_idempotent_and_repairs_damage(self, package):
        manifest, archive, root = package()
        install_speech.install(manifest, archive, root, "cublas")
        install_speech.install(manifest, archive, root, "cublas")
        (root / "cublas64_12.dll").write_bytes(b"corrupted")
        install_speech.install(manifest, archive, root, "cublas")
        assert (root / "cublas64_12.dll").read_bytes() == PAYLOAD

    def test_installs_into_subdirectory(self, package):
        members = [{"archivePath": MEMBER, "file": "bin/x64/cublas.dll", "bytes": len(PAYLOAD), "sha256": sha(PAYLOAD)}]
        manifest, archive, root = package(members=members)
        install_speech.install(manifest, archive, root, "cublas")
        assert (root / "bin/x64/cublas.dll").is_file()

    def test_untrusted_manifest_is_rejected(self, package, monkeypatch):
        manifest, archive, root = package()
        monkeypatch.setattr(install_speech, "GPU_MANIFEST_SHA256", "0" * 64)
        with pytest.raises(ValueError, match="integrity"):
            install_speech.install(manifest, archive, root, "cublas")

    def test_unknown_package(self, package):
        manifest, archive, root = package()
        with pytest.raises(ValueError, match="Unknown"):
            install_speech.install(manifest, archive, root, "cudnn")

    def test_tampered_archive_is_rejected(self, package):
        manifest, archive, root = package()
        data = bytearray(archive.read_bytes()); data[40] ^= 1; archive.write_bytes(bytes(data))
        with pytest.raises(ValueError, match="integrity"):
            install_speech.install(manifest, archive, root, "cublas")
        assert not root.exists() or not any(root.iterdir())

    @pytest.mark.parametrize("bad", ["../evil.dll", "nvidia/../../evil.dll", "/abs/evil.dll", "C:/evil.dll", "a\\..\\evil.dll"])
    def test_unsafe_archive_entry_rejected_before_any_write(self, package, bad):
        manifest, archive, root = package(entries=[(MEMBER, PAYLOAD), (bad, b"x")])
        with pytest.raises(ValueError, match="Unsafe"):
            install_speech.install(manifest, archive, root, "cublas")
        assert not any(root.iterdir())

    def test_case_duplicate_entries_rejected(self, package):
        manifest, archive, root = package(entries=[(MEMBER, PAYLOAD), (MEMBER.upper(), b"x")])
        with pytest.raises(ValueError, match="Ambiguous"):
            install_speech.install(manifest, archive, root, "cublas")

    def test_symlink_entry_rejected(self, package):
        manifest, archive, root = package(entries=[(MEMBER, PAYLOAD), symlink_entry("nvidia/link")])
        with pytest.raises(ValueError, match="linked"):
            install_speech.install(manifest, archive, root, "cublas")

    def test_member_with_wrong_size_rejected_before_writing(self, package):
        members = [{"archivePath": MEMBER, "file": "cublas.dll", "bytes": len(PAYLOAD) + 1, "sha256": sha(PAYLOAD)}]
        manifest, archive, root = package(members=members)
        with pytest.raises(ValueError, match="Missing or malformed"):
            install_speech.install(manifest, archive, root, "cublas")
        assert not any(root.iterdir())

    def test_member_with_wrong_digest_leaves_nothing_behind(self, package):
        members = [{"archivePath": MEMBER, "file": "cublas.dll", "bytes": len(PAYLOAD), "sha256": "0" * 64}]
        manifest, archive, root = package(members=members)
        with pytest.raises(ValueError, match="digest"):
            install_speech.install(manifest, archive, root, "cublas")
        assert not any(root.iterdir())

    @pytest.mark.parametrize("target", ["../escape.dll", "/tmp/escape.dll", "C:evil.dll", "a\\b.dll"])
    def test_manifest_target_outside_root_rejected(self, package, target):
        members = [{"archivePath": MEMBER, "file": target, "bytes": len(PAYLOAD), "sha256": sha(PAYLOAD)}]
        manifest, archive, root = package(members=members)
        with pytest.raises(ValueError, match="Invalid runtime member path"):
            install_speech.install(manifest, archive, root, "cublas")

    def test_symlinked_subdirectory_is_not_followed(self, package, tmp_path):
        members = [{"archivePath": MEMBER, "file": "bin/cublas.dll", "bytes": len(PAYLOAD), "sha256": sha(PAYLOAD)}]
        manifest, archive, root = package(members=members)
        outside = tmp_path / "outside"; outside.mkdir(); root.mkdir()
        link(root / "bin", outside, directory=True)
        with pytest.raises(ValueError, match="Linked"):
            install_speech.install(manifest, archive, root, "cublas")
        assert not any(outside.iterdir())

    def test_symlinked_root_is_rejected(self, package, tmp_path):
        manifest, archive, root = package()
        real = tmp_path / "real"; real.mkdir()
        link(root, real, directory=True)
        with pytest.raises(ValueError, match="Linked"):
            install_speech.install(manifest, archive, root, "cublas")

    def test_existing_symlink_target_is_not_overwritten(self, package, tmp_path):
        manifest, archive, root = package()
        victim = tmp_path / "victim.txt"; victim.write_bytes(b"keep")
        root.mkdir(); link(root / "cublas64_12.dll", victim)
        with pytest.raises(ValueError):
            install_speech.install(manifest, archive, root, "cublas")
        assert victim.read_bytes() == b"keep"

    def test_cli_reports_generic_error(self, package, monkeypatch, capsys):
        manifest, archive, root = package()
        monkeypatch.setattr(install_speech, "GPU_MANIFEST_SHA256", "0" * 64)
        monkeypatch.setattr(sys, "argv", ["install_speech", "--gpu-manifest", str(manifest), "--archive", str(archive),
                                          "--destination", str(root), "--package", "cublas"])
        with pytest.raises(SystemExit) as exit_info:
            install_speech.main()
        assert exit_info.value.code == 1
        output = json.loads(capsys.readouterr().out)
        assert output["installed"] is False and str(manifest) not in output["error"]


class FakeBackend:
    def __init__(self, count, types=()):
        self.count, self.types = count, set(types)
    def get_cuda_device_count(self):
        if isinstance(self.count, Exception):
            raise self.count
        return self.count
    def get_supported_compute_types(self, device):
        return self.types


@pytest.mark.parametrize("backend,reason,supported", [
    (FakeBackend(0), "gpu-unavailable", False),
    (FakeBackend(1, {"float32"}), "gpu-precision-unavailable", False),
    (FakeBackend(2, {"float16", "int8"}), "gpu-detected", True),
    (FakeBackend(RuntimeError("driver")), "gpu-probe-unavailable", False),
])
def test_capabilities_never_claim_readiness(backend, reason, supported):
    result = install_speech.capabilities(backend)
    assert result["reason"] == reason and result["supported"] is supported and result["readinessVerified"] is False
