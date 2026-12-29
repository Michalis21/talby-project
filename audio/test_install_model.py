import hashlib, io, json, sys, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import install_model as im

blobs = {"model.bin": b"M"*3000000, "config.json": b"{}"}
rev = "abc123"
def manifest(dirpath, host="huggingface.co", tamper=None):
    m = {"schema":1,"model":"x/y","revision":rev,"files":[
        {"file":n,"bytes":len(b),"sha256":hashlib.sha256(b).hexdigest(),"url":f"https://{host}/x/y/resolve/{rev}/{n}"} for n,b in blobs.items()]}
    p = Path(dirpath)/"m.json"; p.write_bytes(json.dumps(m).encode()); return p, hashlib.sha256(p.read_bytes()).hexdigest()
calls = []
def opener(serve=None):
    def o(req):
        name = req.full_url.rsplit("/",1)[1]; calls.append(name)
        return io.BytesIO((serve or blobs)[name])
    return o
def expect_fail(fn, msg):
    try: fn()
    except ValueError: print("ok  rejects", msg); return
    raise AssertionError(msg)

with tempfile.TemporaryDirectory() as d:
    mf, h = manifest(d); dest = Path(d)/"models"
    r = im.install(dest, mf, h, opener()); assert r["installed"] and sorted(r["downloaded"])==sorted(blobs); print("ok  fresh install", r["downloaded"])
    calls.clear(); r = im.install(dest, mf, h, opener()); assert r["downloaded"]==[] and not calls; print("ok  rerun downloads nothing")
    assert im.install(dest, mf, h, opener(), verify_only=True)["installed"]; print("ok  verify-only passes")
    (dest/"model.bin").write_bytes(b"bad"); expect_fail(lambda: im.install(dest, mf, h, opener(), verify_only=True), "damaged file in verify-only")
    r = im.install(dest, mf, h, opener()); assert r["downloaded"]==["model.bin"]; print("ok  repairs damaged file")
    (dest/"model.bin").unlink()
    expect_fail(lambda: im.install(dest, mf, h, opener({**blobs,"model.bin":b"N"*3000000})), "tampered download")
    expect_fail(lambda: im.install(dest, mf, h, opener({**blobs,"model.bin":b"M"*3000001})), "oversized download")
    assert not list(dest.glob("*.part")) and not (dest/"model.bin").exists(); print("ok  no partial or bad file left in place")
    expect_fail(lambda: im.install(dest, mf, "0"*64, opener()), "unpinned manifest")
    mf2, h2 = manifest(d, host="evil.example"); expect_fail(lambda: im.install(dest, mf2, h2, opener()), "non-HF host")

def test_symlinked_model(tmp_path):
    # Windows without link privileges must still collect the other audio tests.
    mf, h = manifest(tmp_path)
    dest = tmp_path / "models"
    dest.mkdir()
    (dest / "config.json").write_bytes(blobs["config.json"])
    try:
        (dest / "model.bin").symlink_to(dest / "config.json")
    except OSError as exc:
        if getattr(exc, "winerror", None) != 1314:
            raise
        import pytest
        pytest.skip("Windows account lacks symbolic link privileges")
    expect_fail(lambda: im.install(dest, mf, h, opener()), "symlinked model file")
# real shipped manifest passes pin + structure checks
for file, pin in im.MODELS.values(): m = im.trusted_manifest(file, pin); im.checked_entries(m); print("ok  shipped manifest pinned:", m["model"], m["revision"][:10], m["downloadBytes"])
