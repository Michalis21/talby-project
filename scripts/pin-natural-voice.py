"""Pins the natural voice: reads the downloaded release archive and writes audio/voice-natural-manifest.json.

  python scripts/pin-natural-voice.py ARCHIVE.tar.bz2

Then put the printed SHA-256 into audio/install_voice.py. Only the files the app reads are listed.
"""
import hashlib
import json
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NAME = "sherpa-onnx-supertonic-3-tts-int8-2026-05-11"
WANTED = ("duration_predictor.int8.onnx", "text_encoder.int8.onnx", "vector_estimator.int8.onnx", "vocoder.int8.onnx",
          "tts.json", "unicode_indexer.bin", "voice.bin")


def main():
    archive = Path(sys.argv[1]).read_bytes()
    files = []
    with tarfile.open(sys.argv[1], "r:bz2") as tar:
        for name in WANTED:
            data = tar.extractfile(f"{NAME}/{name}").read()
            files.append({"file": name, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    manifest = {"schema": 1, "model": "Supertonic 3 (int8)", "revision": "2026-05-11",
                "archive": {"url": f"https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/{NAME}.tar.bz2",
                            "folder": NAME, "bytes": len(archive), "sha256": hashlib.sha256(archive).hexdigest()},
                "files": files}
    text = json.dumps(manifest, indent=1) + "\n"
    (ROOT / "audio" / "voice-natural-manifest.json").write_bytes(text.encode())
    print(hashlib.sha256(text.encode()).hexdigest())


if __name__ == "__main__":
    main()
