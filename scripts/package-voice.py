"""Build a relocatable voice runtime (.voice-runtime) from the current tested Python environment.

Run it with the venv's python after installing audio/requirements-lock.txt and applying
scripts/prepare-speech-runtime.py. The speech model is no longer bundled (it downloads on first
voice use since r6.4), so the model copy only happens with --with-model.
Usage: python scripts/package-voice.py [--with-model]
"""
import shutil
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
dest = root / ".voice-runtime"
base = Path(sys.base_prefix)
site = Path(sys.prefix) / "Lib" / "site-packages"
if sys.platform != "win32":
    raise SystemExit("The voice runtime is built on Windows only.")
if sys.version_info[:2] != (3, 12):
    raise SystemExit("The voice runtime is pinned to CPython 3.12 (see audio/platform_support.py).")
ignore = shutil.ignore_patterns("__pycache__", "*.pyc", "*.pyo", "tests", "test", "av", "av.libs", "av-*.dist-info",
    # Nothing at run time reads these: the wake word uses a key phrase (no language model), Talby never
    # downloads through hf_xet, and headers and type stubs are for developers.
    "*.lm.bin", "hf_xet", "hf_xet-*.dist-info", "pip", "pip-*.dist-info", "*.h", "*.hpp", "*.lib", "*.pyi", "*.pxd", "*.pyx")
dest.mkdir(exist_ok=True)
# Remove the obsolete codec dependency from previous local builds, only inside this runtime.
for old in (dest/'Lib/site-packages').glob('av*') if (dest/'Lib/site-packages').exists() else []:
    if old.name in ('av','av.libs') or (old.name.startswith('av-') and old.name.endswith('.dist-info')):
        if not old.resolve().is_relative_to(dest.resolve()):
            raise RuntimeError('Obsolete runtime path escaped the package directory.')
        shutil.rmtree(old)
for name in ["python.exe", "pythonw.exe", "python3.dll", "python312.dll", "vcruntime140.dll", "vcruntime140_1.dll", "LICENSE.txt"]:
    shutil.copy2(base / name, dest / name)
shutil.copytree(base / "DLLs", dest / "DLLs", dirs_exist_ok=True, ignore=ignore)
shutil.copytree(base / "Lib", dest / "Lib", dirs_exist_ok=True,
                ignore=shutil.ignore_patterns("site-packages", "__pycache__", "*.pyc", "test", "tests", "idlelib", "tkinter", "turtledemo", "ensurepip"))
shutil.copytree(site, dest / "Lib" / "site-packages", dirs_exist_ok=True, ignore=ignore)
if "--with-model" in sys.argv:
    cache = root / ".talby-data" / "models" / "models--Systran--faster-whisper-small" / "snapshots"
    models = [folder for folder in cache.iterdir() if (folder / "model.bin").is_file()]
    if not models:
        raise RuntimeError("Download the speech model first.")
    model = max(models, key=lambda folder: folder.stat().st_mtime)
    shutil.copytree(model, root / ".voice-model", dirs_exist_ok=True)
    print("Relocatable voice runtime and multilingual model packaged.")
else:
    print("Relocatable voice runtime packaged (the speech model downloads on first voice use).")
