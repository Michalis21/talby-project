"""Write the pinned manifest for a speech model that is already on this machine.

  python scripts/pin-speech-model.py MODEL_DIR ID OWNER/NAME

Reads only local files: the revision comes from the notes the Hugging Face downloader leaves next to them.
The result goes to audio/, and its own SHA-256 into audio/install_model.py.
"""
import hashlib
import json
from pathlib import Path
import sys

folder, ident, model = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
notes = folder / ".cache" / "huggingface" / "download"
files, revisions = [], set()
for path in sorted(p for p in folder.iterdir() if p.is_file() and p.name != ".gitattributes"):
    revision = (notes / (path.name + ".metadata")).read_text(encoding="utf8").splitlines()[0].strip()
    revisions.add(revision)
    digest = hashlib.sha256()
    with path.open("rb") as source:
        while block := source.read(1 << 20):
            digest.update(block)
    files.append({"file": path.name, "bytes": path.stat().st_size, "sha256": digest.hexdigest(),
                  "url": f"https://huggingface.co/{model}/resolve/{revision}/{path.name}"})
if len(revisions) != 1:
    raise SystemExit("The files come from different revisions.")
print(json.dumps({"schema": 1, "id": ident, "model": model, "revision": revisions.pop(), "license": "MIT",
                  "downloadBytes": sum(f["bytes"] for f in files), "files": files}, indent=2))
