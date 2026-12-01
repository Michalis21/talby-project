"""Apply a documented PCM-only adapter to the pinned faster-whisper 1.2.1.
The upstream package is MIT licensed; its original license remains in the runtime.
This replaces only its codec adapter, removing the need to distribute GPL codecs.
"""
import importlib.metadata
from pathlib import Path
import shutil,sys
root=Path(__file__).resolve().parents[1]
if importlib.metadata.version('faster-whisper')!='1.2.1':
    raise RuntimeError('Review the PCM adapter against this faster-whisper version first.')
site=Path(sys.prefix)/'Lib/site-packages'
shutil.copy2(root/'audio/pcm.py',site/'talby_pcm.py')
(site/'faster_whisper/audio.py').write_text('''"""Talby modification: PCM-only adapter, replacing upstream PyAV decoding.
Original faster-whisper 1.2.1: https://github.com/SYSTRAN/faster-whisper (MIT).
No compressed-media decoding is exposed by this build.
"""
from talby_pcm import decode_audio, pad_or_trim
''',encoding='utf8')
print('Pinned speech runtime now uses the Talby PCM adapter.')
