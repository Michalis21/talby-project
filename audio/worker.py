"""Always-on local wake detection, independent of speech inference and AI tasks.
Transient audio stays in memory; microphone audio is never saved or transmitted.
"""
from platform_support import prepare_platform
prepare_platform()
import argparse
from collections import deque
import json
from pathlib import Path
import queue
import sys
import threading
import time
import wave
from uuid import uuid4
from dataclasses import replace
from contextlib import contextmanager, ExitStack
from denoise import NoiseSuppressor, suppression_enabled
from early_final import EarlyFinal, has_speech
from preview import LivePreview, mode_enabled
from endpointing import QUICK, pause_for
from turn_model import TurnWatch
from activation import WakeDetector, SpeechGate, CommandEndpoint, WakeProbe, wake_word_end, wake_boundary_complete, has_wake_name
from pcm import PCMResampler
from transcription import recognize_pcm, hint_text
from inference import LocalWhisper, failure_category
from quality import EnhancedWhisper
from startup import warm_up
from devices import DefaultInputWatcher, refresh_portaudio

_emit_lock = threading.Lock()

def emit(kind, **values):
    # ASCII JSON escapes round-trip Unicode without depending on Windows pipe code pages.
    # Model preparation and microphone/main-loop events can run concurrently.
    # Keep payload + newline + flush indivisible, or valid packets can merge.
    with _emit_lock:
        print(json.dumps({"type": kind, **values}, ensure_ascii=True), flush=True)

def input_settings(sd, device, extra_settings=None):
    selected = None if not device else int(device) if str(device).isdigit() else device
    info = sd.query_devices(selected, "input")
    try:
        sd.check_input_settings(device=selected, channels=1, dtype="int16", samplerate=16000, extra_settings=extra_settings)
        rate = 16000
    except Exception:
        rate = int(info["default_samplerate"])
        sd.check_input_settings(device=selected, channels=1, dtype="int16", samplerate=rate, extra_settings=extra_settings)
    return selected, rate

def speech_input(sd, requested, **stream_args):
    """Request the driver's Speech category on the SAME microphone, if possible.

    This is a processing hint, not proof of noise suppression/AEC. Shared mode,
    no render/loopback capture, no communications ducking, no OS settings change.
    The explicit device is never replaced; automatic migration is allowed only
    for an unambiguous matching WASAPI default endpoint. Unsupported APIs and
    category/open failures fall back to the original selected input.
    """
    original, _ = input_settings(sd, requested)
    candidate = None
    if sys.platform == 'win32' and hasattr(sd, 'WasapiSettings'):
        try:
            info = sd.query_devices(original, 'input')
            hosts = sd.query_hostapis()
            host = hosts[info['hostapi']]
            if host['name'] == 'Windows WASAPI':
                candidate = info['index']
            elif not requested:
                api = next((n for n, item in enumerate(hosts) if item['name'] == 'Windows WASAPI'), None)
                if api is not None:
                    index = hosts[api]['default_input_device']
                    devices = sd.query_devices()
                    name = info['name'].strip().casefold()
                    # MME truncates device names. Never fuzzy-match a different
                    # device, or choose among two similarly named WASAPI inputs.
                    matches = [d for d in devices if d['hostapi'] == api and d['max_input_channels'] > 0 and (d['name'].strip().casefold() == name or len(name) >= 24 and d['name'].strip().casefold().startswith(name))]
                    if len(matches) == 1 and matches[0]['index'] == index:
                        candidate = index
            if candidate is not None:
                extra = sd.WasapiSettings()
                # sounddevice0.5.6 does not expose category in its constructor;
                # its pinned CFFI binding exposes the public PortAudio structure.
                extra._streaminfo.streamCategory = sd._lib.eAudioCategorySpeech
                device, rate = input_settings(sd, candidate, extra)
                stream = sd.RawInputStream(device=device, samplerate=rate, blocksize=round(rate*.08), dtype='int16', channels=1, extra_settings=extra, **stream_args)
                return stream, rate, {'host_api':'wasapi','category':'speech','effects_verified':False,'fallback':False}
        except Exception:
            pass  # Keep the user's original device available on older drivers.
    device, rate = input_settings(sd, requested)
    stream = sd.RawInputStream(device=device, samplerate=rate, blocksize=round(rate*.08), dtype='int16', channels=1, **stream_args)
    return stream, rate, {'host_api':'default','category':'default','effects_verified':False,'fallback':candidate is not None}

def compare_inputs(sd, np, seconds=4.0):
    """Open every microphone at once for one spoken sentence and report each one's clarity."""
    import mic_doctor
    devices = list(sd.query_devices())
    try:
        default_index = sd.default.device[0]
    except Exception:
        default_index = None
    indexes = mic_doctor.candidates(devices, [], default_index if isinstance(default_index, int) and default_index >= 0 else None)
    streams, buffers, rates = [], {}, {}
    with ExitStack() as stack:
        for index in indexes:
            try:
                device, rate = input_settings(sd, str(index))
                chunks = buffers.setdefault(index, [])
                def keep(data, frames, time_info, status, chunks=chunks):
                    chunks.append(bytes(data))
                stream = sd.RawInputStream(device=device, samplerate=rate, blocksize=round(rate * .02), dtype="int16", channels=1, callback=keep)
                stack.enter_context(stream)
                rates[index] = rate
                streams.append(index)
            except Exception:
                buffers.pop(index, None)
        if not streams:
            emit("input_compare", results=[], default=default_index if isinstance(default_index, int) else -1)
            return
        emit("input_compare_listening", seconds=seconds, count=len(streams))
        time.sleep(seconds)
    results = []
    for index in streams:
        samples = np.frombuffer(b"".join(buffers.get(index, [])), dtype=np.int16).astype(np.float32) / 32768
        measured = mic_doctor.clarity(samples, rates[index])
        if measured:
            results.append({"index": index, "name": str(devices[index]["name"])[:120], **measured})
        buffers[index] = []
    emit("input_compare", results=results, default=default_index if isinstance(default_index, int) else -1)


@contextmanager
def speech_stream(sd, requested, **stream_args):
    stream, rate, info = speech_input(sd, requested, **stream_args)
    with ExitStack() as stack:
        try:
            stack.enter_context(stream)
        except Exception:
            if info['category'] != 'speech':
                raise
            # Some drivers accept the format but reject the category on Start.
            # Close that stream before opening the original selected device.
            try:stream.close()
            except Exception:pass
            device, rate = input_settings(sd, requested)
            stream = sd.RawInputStream(device=device, samplerate=rate, blocksize=round(rate*.08), dtype='int16', channels=1, **stream_args)
            stack.enter_context(stream)
            info = {'host_api':'default','category':'default','effects_verified':False,'fallback':True}
        yield stream, rate, info

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--language", choices=["auto", "el", "en"], default="auto")
    parser.add_argument("--preferred-languages", default="el,en")
    parser.add_argument("--model-cache", default=str(Path(__file__).parent / "models"))
    parser.add_argument("--inference-device", choices=["auto", "cpu", "cuda"], default="auto")
    parser.add_argument("--quality-model")
    parser.add_argument("--quality-manifest")
    parser.add_argument("--gpu-runtime")
    parser.add_argument("--gpu-manifest")
    parser.add_argument("--sensitivity", choices=["low", "balanced", "high"], default="balanced")
    parser.add_argument("--device", default="")
    parser.add_argument("--devices", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--check-input", action="store_true")
    parser.add_argument("--test-input", action="store_true")
    # Mic doctor: every microphone listens to the same sentence; the clearest wins.
    parser.add_argument("--compare-inputs", action="store_true")
    parser.add_argument("--fixture")
    parser.add_argument("--transcribe-fixture")
    parser.add_argument("--endpoint-seconds", type=float, default=1.4)
    parser.add_argument("--max-capture-seconds", type=float, default=60)
    parser.add_argument("--cpu-threads", type=int, choices=range(1, 17), default=4, metavar="1-16")
    # Hotkey-only listening: keep the input open for requested captures, never start one from a wake phrase.
    parser.add_argument("--no-wake", action="store_true")
    # Cleans only the copy heard by the wake detector; transcription keeps the original audio.
    parser.add_argument("--noise-suppression", choices=["on", "off"], default="on")
    # Live words while speaking (display only). auto = only when speech runs on the GPU.
    parser.add_argument("--live-preview", choices=["auto", "on", "off"], default="auto")
    args = parser.parse_args()
    if not 0.6 <= args.endpoint_seconds <= 3 or not 5 <= args.max_capture_seconds <= 120:
        parser.error("Choose supported capture limits.")
    try:
        import numpy as np
        # Automated checks only: TALBY_VIRTUAL_MIC replaces the sound card with WAV files (virtual_mic.py).
        from virtual_mic import from_environment
        sd = from_environment()
        virtual_input = sd is not None
        if sd is None:
            import sounddevice as sd
        if args.compare_inputs:
            # The automated-check microphone is one shared WAV queue: comparing it would
            # consume the next test clip, so it reports no physical microphones instead.
            if virtual_input:
                emit("input_compare", results=[], default=-1)
            else:
                compare_inputs(sd, np)
            return
        from faster_whisper import WhisperModel
        from window import GaveUp, may_stop, quick_whisper
        WhisperModel = quick_whisper(WhisperModel)
        if args.devices:
            emit("devices", devices=[{"index": i, "name": d["name"], "channels": d["max_input_channels"]} for i, d in enumerate(sd.query_devices()) if d["max_input_channels"] > 0])
            return
        if args.test_input:
            with speech_stream(sd, args.device) as (stream, input_rate, _):
                loudest, peak, overflowed = 0.0, 0.0, False
                for _ in range(15):
                    data, overflow = stream.read(round(input_rate*.2))
                    samples = np.frombuffer(data, dtype=np.int16).astype(np.float32)/32768
                    if not samples.size:
                        raise ValueError("No input samples.")
                    overflowed = overflowed or overflow
                    loudest = max(loudest,float(np.sqrt(np.mean(samples*samples))))
                    peak = max(peak,float(np.max(np.abs(samples))))
                emit("input_test", level=round(loudest,6), peak=round(peak,6), overflowed=overflowed)
            return
        detector = WakeDetector(args.sensitivity)
        gate = SpeechGate()
        wake_cleaner = NoiseSuppressor(suppression_enabled(args.noise_suppression))
        if args.check:
            emit("check", decoder=True, speech_import=True, vad=True, input_devices=sum(d["max_input_channels"] > 0 for d in sd.query_devices()))
            return
        if args.fixture:
            detected = False
            with wave.open(args.fixture, "rb") as source:
                if source.getframerate() != 16000 or source.getnchannels() != 1 or source.getsampwidth() != 2:
                    raise ValueError("Fixture must be 16 kHz mono PCM16.")
                when = detector.reset_time
                while block := source.readframes(1280):
                    spoken, _ = gate.classify(block)
                    when += len(block) / 32000
                    if detector.process(wake_cleaner.process(block), spoken > 0, when):
                        detected = True
            emit("fixture", wake_detected=detected)
            return
        model = None
        model_source = args.model_cache if (Path(args.model_cache) / "model.bin").is_file() else "small"
        local_engine = LocalWhisper(model_source, args.model_cache, "cpu" if any((args.quality_model, args.quality_manifest, args.gpu_runtime, args.gpu_manifest)) else args.inference_device, factory=WhisperModel, cpu_threads=args.cpu_threads)
        startup_messages = {
            'verify-model': 'Checking the local speech model…',
            'verify-runtime': 'Checking voice acceleration files…',
            'load-model': 'Loading your local speech model…',
            'warmup': 'Warming up speech recognition…',
        }
        enhanced = EnhancedWhisper(args.quality_model, args.quality_manifest, args.gpu_runtime, args.gpu_manifest,
            factory=WhisperModel, cache=Path(args.model_cache) / 'verified-assets.json',
            progress=lambda stage: emit('status', state='starting', message=startup_messages[stage]))
        model_lock = threading.Lock()
        def load_model():
            nonlocal model
            if model is None:
                model = local_engine.load()
            return model
        preferred_languages = tuple(value for value in args.preferred_languages.split(",")
                                    if value in ("el", "en", "de", "fr", "es", "it", "pt", "ar"))[:8] or ("el", "en")

        # The person's own dictionary words, sent by the app over stdin (never on the command line).
        hints = {"text": None}
        def recognize_with(engine, audio, wake_capture=False, language_audio=None, command_audio=None, foreground_floor=0):
            return recognize_pcm(engine, audio, language=args.language, preferred=preferred_languages,
                                 wake_capture=wake_capture, language_audio=language_audio,
                                 command_audio=command_audio, foreground_floor=foreground_floor,
                                 hotwords=hints["text"])

        # How long the last full decode took once it had the model, and how often it went back to the recording.
        # A pause probe holds the model, so probes run only where a decode is quick (about a second).
        decode_speed = {"last": None, "listens": 0}
        def inference_metadata():
            return {**enhanced.metadata(local_engine.metadata), 'standard_model_loaded':local_engine.model is not None}
        def recognize(audio, wake_capture=False, language_audio=None,command_audio=None,foreground_floor=0,outdated=None):
            with model_lock:
                begun = time.perf_counter()
                engine = enhanced.engine or load_model()
                try:
                    with may_stop(engine, outdated):
                        result = recognize_with(engine, audio, wake_capture, language_audio,command_audio,foreground_floor)
                    decode_speed.update(last=time.perf_counter() - begun, listens=getattr(engine, "listens", 0))
                    return result
                except Exception as error:
                    if engine is not enhanced.engine or enhanced.engine is None:
                        raise
                    # A later GPU/OOM failure retries only local transcription of
                    # the SAME immutable PCM. No partial text reaches execution.
                    enhanced.disable(error)
                    emit("model", ready=True, inference=inference_metadata())
                    return recognize_with(load_model(), audio, wake_capture, language_audio,command_audio,foreground_floor)
        if args.transcribe_fixture:
            started = time.perf_counter()
            if enhanced.prepare() is None:
                load_model()
            result = recognize(args.transcribe_fixture)
            emit("fixture_transcript", **result.packet(), seconds=round(time.perf_counter()-started, 3), inference=inference_metadata())
            return
        if args.check_input:
            with speech_stream(sd, args.device) as (stream, input_rate, input_info):
                data, _ = stream.read(round(input_rate*.2))
                samples = np.frombuffer(data, dtype=np.int16).astype(np.float32)/32768
                emit("input_check", opened=True, sample_rate=input_rate, bytes_received=len(data),
                     rms=round(float(np.sqrt(np.mean(samples*samples))), 6),
                     nonzero_samples=int(np.count_nonzero(samples)), input=input_info)
            return
        controls, blocks, results = queue.Queue(), queue.Queue(maxsize=18), queue.Queue()
        def wake_loop():
            """Something is ready. Without this it would wait for the next block of sound, up to 80 ms."""
            try:
                blocks.put_nowait(None)
            except queue.Full:
                pass  # blocks are waiting, so the loop is about to run anyway
        inference = queue.Queue(maxsize=1)
        verification = queue.Queue()
        ring = deque(maxlen=50)  # Four seconds of transient context for a noisy wake; never persisted.
        capture = []
        mode, generation, voiced = "wake", 0, 0
        session_id = str(uuid4())
        capture_origin, finish_requested = "manual", False
        # Hold to talk: while the shortcut is held, pauses never end the capture.
        capture_held = False
        capture_endpoint = args.endpoint_seconds
        command_endpoint, command_boundary = None, 0
        verified_wake_boundary = 0
        activation_floor = 0
        wake_confirmed_at, inference_end = None, 0
        recover_empty, retained_audio_lost = False, False
        pending_background = None
        pcm_position = 0
        verify_buffer = deque(maxlen=150)  # Bounded retained audio while a verifier runs.
        input_sequence, next_sequence = 0, 0
        started = last_voice = last_block = time.monotonic()
        heartbeat = level_time = 0
        verify_pending = False
        candidate_verify_after = 0
        wake_probe = WakeProbe(1.5 if args.sensitivity == 'high' else 3)
        live_preview = LivePreview(False)
        def preview_engine():
            # Never load a model just for a preview.
            return enhanced.engine or local_engine.model
        def publish_preview(text, stamp, stable_chars=0):
            emit("partial", id=f"{session_id}:{stamp}", text=text, stable_chars=stable_chars)
        last_voice_position = 0
        # Adaptive endpointing state (see endpointing.py).
        understood = (None, "", None)  # generation, the words, and the pause that is enough after them
        turn = TurnWatch()  # whether the voice itself sounds finished
        turn.warm()
        timing = {}  # how the last transcript was made
        early_voice = None  # the speech the early final decode was made for
        endpoint_generation, voice_until, last_seen_voice, capture_pause = None, None, 0, args.endpoint_seconds
        # The pill's "about to act" ring: one event when a pause starts, one if speech resumes. Display only.
        pause_ring = {"voice": None, "waiting": False}
        speech_run = 0
        recent_speech = 0
        # B6 "Play back what you heard": the last five spoken requests, in memory only. Nothing is
        # written to disk and everything is gone when Talby closes or on "Forget what you heard".
        replays = deque(maxlen=5)
        def send_replay(wanted):
            import base64
            import mic_doctor
            found = next((item for item in reversed(replays) if not wanted or item[0] == wanted), None)
            if found is None:
                emit("replay", id=wanted or "", found=False)
                return
            replay_id, pcm = found
            samples = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768
            stats = mic_doctor.clarity(samples, 16000) or {}
            step = 36000
            chunks = 0
            for start in range(0, len(pcm), step):
                emit("replay-chunk", id=replay_id, seq=chunks, data=base64.b64encode(pcm[start:start + step]).decode("ascii"))
                chunks += 1
            emit("replay", id=replay_id, found=True, seconds=round(len(pcm) / 32000, 2), chunks=chunks, **stats)
        def read_controls():
            for line in sys.stdin:
                try:
                    packet = json.loads(line)
                    if isinstance(packet, dict) and packet.get("type") == "replay":
                        wanted = packet.get("id")
                        send_replay(wanted if isinstance(wanted, str) and len(wanted) <= 120 else None)
                        continue
                    if isinstance(packet, dict) and packet.get("type") == "forget-replays":
                        replays.clear()
                        continue
                    if isinstance(packet, dict) and packet.get("type") in ("quit", "capture", "followup", "stop", "cancel", "resume", "pause", "hotwords", "hold", "ready"):
                        controls.put(packet)
                        wake_loop()
                except (ValueError, TypeError):
                    pass
            controls.put({"type": "quit"})
            wake_loop()
        def callback(indata, frames, timing, status):
            nonlocal input_sequence
            packet = (input_sequence, bytes(indata), bool(getattr(status, "input_overflow", False)))
            input_sequence += 1
            try:
                blocks.put_nowait(packet)
            except queue.Full:
                try:
                    blocks.get_nowait()
                    blocks.put_nowait(packet)
                except (queue.Empty, queue.Full):
                    pass
        early_final = EarlyFinal(recognize, lambda rest: has_speech(rest, max(.0006, gate.noise_floor * 1.2)))
        def final_request():
            """Everything the final decode needs, from the audio captured so far."""
            audio = np.frombuffer(b"".join(capture), dtype=np.int16).astype(np.float32)/32768
            # Keep all captured PCM in memory for recovery.
            # Only the alignment-verified wake/pre-roll ends
            # before this region. Every subsequent sample,
            # including pauses/quiet words, reaches final ASR.
            language_offset = max(0, command_boundary - 640 - (pcm_position - len(audio)))
            language_audio = audio[language_offset:] if capture_origin == "wake" else None
            command_offset=max(0,verified_wake_boundary-(pcm_position-len(audio)))
            command_audio=audio[command_offset:] if capture_origin=='wake' else None
            foreground_floor=command_endpoint.gate.foreground_floor if command_endpoint is not None else gate.foreground_floor
            return audio, capture_origin == "wake", language_audio, command_audio, foreground_floor
        def heard_early(stamp, covered, run):
            def then(result):
                live_preview.finish(run)
                if result is not None and result.status == "ready":
                    live_preview.accept(result.text, stamp, publish_preview, covered, settled=True)
            return then
        def transcribe(audio, stamp, wake_capture, limited, language_audio=None,command_audio=None,foreground_floor=0):
            try:
                begun = time.perf_counter()
                result = early_final.take(stamp, audio)
                early = result is not None
                if not early:
                    result = recognize(audio, wake_capture, language_audio,command_audio,foreground_floor)
                # Numbers only, for the timing report: was it ready early, how long the wait and the decode were.
                timing.update(early=early, wait_ms=round((time.perf_counter() - begun) * 1000), decode_ms=round((decode_speed["last"] or 0) * 1000), listens=decode_speed["listens"])
                if limited and result.text:
                    result = replace(result, status="unclear")
                results.put((stamp, result, None))
                wake_loop()
            except Exception:
                results.put((stamp, "", "The local speech model could not process this audio. Check Setup Voice and restart voice activation."))
                wake_loop()
        def inference_loop():
            while True:
                transcribe(*inference.get())
        # Whisper forced to English rewrites a spoken Greek wake into English
        # words (and the reverse), so the exact phrase never matches. Try the
        # configured language first and the other one only if that pass did
        # not confirm. Every pass still requires the complete local phrase.
        wake_languages = {"en": ("en",), "el": ("el", "en"), "auto": ("en", "el")}[args.language]
        def verify_wake(audio, stamp, audio_start):
            try:
                # Once something else started (the shortcut, a newer check), nobody reads this answer.
                outdated = lambda: stamp != generation
                with model_lock:
                    engine = enhanced.engine or load_model()
                    def verify_language(selected, language):
                        boundary=None
                        heard_name=False
                        # Prefer a short, recent phrase over unrelated earlier
                        # television speech. A full-context retry preserves long
                        # or slowly spoken wakes; neither path guesses a phrase.
                        offsets=[max(0,len(audio)-48000)]
                        if offsets[0]:offsets.append(0)
                        for offset in offsets:
                            if outdated():raise GaveUp
                            region=audio[offset:]
                            segments, _ = selected.transcribe(region, language=language, beam_size=3, temperature=0,
                                condition_on_previous_text=False, hotwords="Talby",max_new_tokens=48,vad_filter=True, word_timestamps=True)
                            segments=list(segments)
                            heard_name=heard_name or has_wake_name(' '.join(segment.text for segment in segments))
                            ending=wake_word_end(segments,len(region)/16000)
                            if ending is not None:
                                if not wake_boundary_complete(ending,len(region)/16000):
                                    return None,0,True
                                boundary=offset/16000+ending
                                break
                        if boundary is None and heard_name:
                            # Reproduced on5dB noisy PCM: VAD removed the quiet
                            # 'Hey', leaving 'A Talby'/'Talby'. One bounded retry
                            # on ORIGINAL full audio gives the recognizer another
                            # chance; it does not guarantee recovery. The complete
                            # exact phrase is still mandatory.
                            segments,_=selected.transcribe(audio,language=language,beam_size=3,temperature=0,
                                condition_on_previous_text=False,hotwords='Talby',max_new_tokens=48,vad_filter=False,word_timestamps=True)
                            ending=wake_word_end(list(segments),len(audio)/16000)
                            if ending is not None:
                                if not wake_boundary_complete(ending,len(audio)/16000):return None,0,True
                                boundary=ending
                        if boundary is None:return None,0,heard_name
                        end=max(0,min(len(audio),round(boundary*16000)))
                        reference=audio[max(0,end-24000):end]
                        frames=[float(np.sqrt(np.mean(reference[offset:offset+320]**2))) for offset in range(0,len(reference)-319,320)]
                        floor=min(.05,float(np.quantile(frames,.75))*.35) if frames else 0
                        return boundary,floor,False
                    def verify_with(selected):
                        retry=False
                        for language in wake_languages:
                            boundary,floor,incomplete=verify_language(selected,language)
                            if boundary is not None:return boundary,floor,incomplete
                            retry=retry or incomplete
                        return None,0,retry
                    try:
                        with may_stop(engine, outdated):
                            boundary,foreground_floor,incomplete = verify_with(engine)
                    except Exception as error:
                        if engine is not enhanced.engine or enhanced.engine is None:
                            raise
                        enhanced.disable(error)
                        emit('model', ready=True, inference=inference_metadata())
                        boundary,foreground_floor,incomplete = verify_with(load_model())
                verification.put((stamp, None if boundary is None else audio_start + round(boundary * 16000),
                                  audio_start, audio_start + len(audio), foreground_floor, incomplete))
            except (Exception, GaveUp):
                verification.put((stamp, None, audio_start, audio_start + len(audio), 0, False))
        def command_onset(boundary, now, confirmed_at=None, foreground_floor=None):
            nonlocal command_endpoint, command_boundary, voiced, last_voice, started, wake_confirmed_at, activation_floor,verified_wake_boundary
            if foreground_floor is not None:activation_floor=foreground_floor
            if confirmed_at is None:verified_wake_boundary=boundary
            wake_confirmed_at = now if confirmed_at is None else confirmed_at
            command_endpoint = CommandEndpoint(wake_confirmed_at, args.endpoint_seconds, gate=SpeechGate(gate.noise_floor, max(gate.foreground_floor*1.75,activation_floor)),minimum_voiced=3200)
            command_boundary = boundary + 640  # Ignore a 40ms wake tail for VAD only.
            position = pcm_position - sum(len(block) // 2 for block in capture)
            for block in capture:
                end = position + len(block) // 2
                if end > command_boundary:
                    trimmed = block[max(0, command_boundary - position) * 2:]
                    command_endpoint.feed(trimmed, now - max(0, pcm_position - end) / 16000)
                position = end
            voiced, last_voice = command_endpoint.voiced, command_endpoint.last_voice
            started = wake_confirmed_at
        def release_standard():
            nonlocal model
            standard, model, local_engine.model = local_engine.model, None, None
            if standard is not None:
                LocalWhisper._release(standard)
        def warmup():
            try:
                warm_up(enhanced, load_model, release_standard, model_lock,
                        lambda: emit("model", ready=True, inference=inference_metadata()),
                        (Path(args.model_cache) / "model.bin").is_file())
                if args.live_preview == "auto" and args.language == "en" and enhanced.engine is None and local_engine.model is not None:
                    live_preview.measure(local_engine.model, model_lock)
            except Exception as error:
                memory=failure_category(error)=='gpu-memory-unavailable'
                emit("error", recoverable=False, code='model-memory' if memory else 'model-unavailable',
                     message="There is not enough available memory to start local voice. Close a few apps, then enable voice again." if memory else "Local speech could not start. Your conversations are preserved; check Voice diagnostics, then enable voice again.")
        threading.Thread(target=read_controls, daemon=True).start()
        threading.Thread(target=inference_loop, daemon=True).start()
        # On "Default", follow Windows when the default microphone changes or the current
        # one stops (a headset plugged in or out), by reopening only the input stream.
        # The speech models stay loaded. A microphone the person chose is never replaced.
        follow_default = not args.device and not virtual_input
        input_watch = DefaultInputWatcher().start() if follow_default else None
        def input_name(stream):
            try:
                return str(sd.query_devices(stream.device, "input")["name"])[:120]
            except Exception:
                return ""
        with ExitStack() as input_stack:
            stream, input_rate, input_info = input_stack.enter_context(speech_stream(sd, args.device, callback=callback))
            resampler = PCMResampler(input_rate) if input_rate != 16000 else None
            emit('input', sample_rate=input_rate, **input_info)
            input_ready = False
            threading.Thread(target=warmup, daemon=True).start()
            reopen_reason, stalled_reopens = None, 0
            def close_input():
                try:
                    input_stack.close()
                except Exception:
                    pass  # An unplugged device can fail to close; it is gone either way.
            while True:
                now = time.monotonic()
                if now - heartbeat >= 1:
                    emit("heartbeat")
                    heartbeat = now
                if input_watch is not None and reopen_reason is None and input_watch.changed.is_set() and mode in ("wake", "paused") and not verify_pending:
                    reopen_reason = "default-changed"
                if reopen_reason is not None:
                    reason, reopen_reason = reopen_reason, None
                    close_input()
                    opened = None
                    for attempt in range(4):
                        try:
                            refresh_portaudio(sd)
                            while not blocks.empty():
                                blocks.get_nowait()
                            next_sequence = input_sequence
                            opened = input_stack.enter_context(speech_stream(sd, args.device, callback=callback))
                            break
                        except Exception:
                            close_input()
                            emit("heartbeat")
                            time.sleep(1.5)
                    if opened is None:
                        raise sd.PortAudioError("Microphone stopped delivering audio")
                    stream, input_rate, input_info = opened
                    if input_watch is not None:
                        input_watch.adopt()
                    now = last_block = time.monotonic()
                    resampler = PCMResampler(input_rate) if input_rate != 16000 else None
                    # A different microphone has a different noise floor: start the
                    # gate, cleaner and wake detector fresh.
                    gate = SpeechGate()
                    wake_cleaner = NoiseSuppressor(suppression_enabled(args.noise_suppression))
                    pending_background = None
                    wake_probe.clear_foreground()
                    ring.clear()
                    verify_buffer.clear()
                    speech_run = 0
                    detector.reset(now)
                    if mode in ("candidate", "capture"):
                        if mode == "capture":
                            emit("capture-error", id=f"{session_id}:{generation}", code="audio_overflow", message="The microphone changed. Please try that again.")
                        generation += 1
                        mode, capture = "wake", []
                        finish_requested = False
                        command_endpoint = None
                    elif mode == "processing" and capture_origin == "wake":
                        retained_audio_lost = True
                    input_ready = False
                    emit('input', sample_rate=input_rate, **input_info)
                    emit("input-switched", reason=reason, name=input_name(stream))
                    continue
                while not controls.empty():
                    control = controls.get_nowait()
                    kind = control.get("type")
                    if kind == "quit":
                        return
                    if kind == "hotwords":
                        words = control.get("words")
                        hints["text"] = hint_text(words) if isinstance(words, list) else None
                        continue
                    if kind == "ready":
                        # The app understood the settled words as a whole request (request-ready.cjs).
                        seconds = control.get("pause")
                        if control.get("id") == f"{session_id}:{generation}" and isinstance(seconds, (int, float)) and QUICK <= seconds <= 3 and control.get("text") == live_preview.last_text[0]:
                            understood = (generation, live_preview.heard[0], float(seconds))
                        continue
                    if kind in ("capture", "followup"):
                        pending_background=None
                        seconds = control.get("seconds", 3)
                        if kind == "followup" and (not isinstance(seconds, (int, float)) or not 3 <= seconds <= 60):
                            continue
                        generation += 1
                        mode, capture, voiced = "capture", [], 0
                        started = last_voice = now
                        capture_origin, finish_requested = "followup" if kind == "followup" else "manual", False
                        capture_held = False
                        # Dictation asks for a longer pause before the capture ends.
                        requested_endpoint = control.get("endpoint")
                        capture_endpoint = float(requested_endpoint) if kind == "capture" and isinstance(requested_endpoint, (int, float)) and not isinstance(requested_endpoint, bool) and 0.6 <= requested_endpoint <= 4 else args.endpoint_seconds
                        wake_probe.clear_foreground()
                        command_endpoint = CommandEndpoint(now, args.endpoint_seconds, wait_seconds=seconds, gate=SpeechGate(gate.noise_floor, max(gate.foreground_floor,activation_floor))) if kind == "followup" else None
                        command_boundary = pcm_position
                        retained_audio_lost = False
                        emit("capture-started", id=f"{session_id}:{generation}", request_id=control.get("request_id"))
                    elif kind == "stop" and mode == "capture":
                        finish_requested = True
                    elif kind == "hold" and mode == "capture" and capture_origin == "manual":
                        capture_held = True
                    elif kind in ("cancel", "resume"):
                        pending_background=None
                        generation += 1
                        mode, capture = "wake", []
                        finish_requested = False
                        command_endpoint = None
                        retained_audio_lost = False
                        verify_buffer.clear()
                        speech_run = 0
                        wake_probe.clear_foreground()
                        ring.clear()
                        detector.reset(now)
                        if input_ready:
                            emit("status", state="ready", message="Listening locally for Hey Talby")
                        emit("control-ack", request_id=control.get("request_id"), mode=mode)
                    elif kind == "pause":
                        pending_background=None
                        # Pause command capture, never the wake detector.
                        generation += 1
                        mode, capture = "paused", []
                        finish_requested = False
                        command_endpoint = None
                        retained_audio_lost = False
                        verify_buffer.clear()
                        ring.clear()
                        speech_run = 0
                        wake_probe.clear_foreground()
                        emit("control-ack", request_id=control.get("request_id"), mode=mode)
                while not verification.empty():
                    stamp, boundary, verified_start, verified_end, foreground_floor, incomplete = verification.get_nowait()
                    verify_pending = False
                    if stamp != generation:
                        continue
                    if incomplete and wake_probe.retry_context():
                        if mode not in ("candidate", "capture", "processing"):
                            retained_start = pcm_position - sum(len(block) // 2 for block in verify_buffer)
                            if not verify_buffer or retained_start > verified_start:
                                verify_buffer.clear()
                                continue
                            # Retain the SAME original context across a partial
                            # background verification. Taking a new rolling
                            # window can drop 'Hey' before the next attempt.
                            mode, capture, voiced = "candidate", list(verify_buffer), 0
                            capture_origin, finish_requested = "wake", False
                            capture_endpoint = args.endpoint_seconds
                            command_endpoint = None
                            retained_audio_lost = False
                            started = last_voice = now
                            verify_buffer.clear()
                        # Keep the same candidate and all incoming command PCM.
                        # A normal background probe may retry its completed tail;
                        # it still needs exact phrase/alignment verification.
                        # A fast recognizer must not spend both retries on the
                        # same unfinished syllable. Require 360ms of PCM beyond
                        # the submitted window, including frames received while
                        # that inference was already running.
                        candidate_verify_after = verified_end + 5760
                        continue
                    if mode == "candidate":
                        if boundary is not None:
                            mode = "capture"
                            command_onset(boundary, now,foreground_floor=foreground_floor)
                            emit("wake", id=f"{session_id}:{generation}", source="confirmed-keyword")
                        else:
                            generation += 1
                            mode, capture = "wake", []
                            # The rejected snapshot and the live input have
                            # separate boundaries. Keep a new wake that began
                            # while the verifier was still running.
                            ring_start = pcm_position - sum(len(block) // 2 for block in ring)
                            while ring and ring_start + len(ring[0]) // 2 <= verified_end:
                                ring_start += len(ring.popleft()) // 2
                            speech_run = min(speech_run, pcm_position - ring_start) if last_voice_position > verified_end else 0
                            wake_probe.clear_foreground()
                            detector.reset(now)
                    elif boundary is not None and mode not in ("capture", "processing"):
                        retained_start = pcm_position - sum(len(block) // 2 for block in verify_buffer)
                        if not verify_buffer or retained_start > verified_start:
                            verify_buffer.clear()
                            continue
                        generation += 1
                        pending_background=None
                        mode, capture = "capture", list(verify_buffer)
                        capture_origin, finish_requested = "wake", False
                        capture_endpoint = args.endpoint_seconds
                        command_onset(boundary, now,foreground_floor=foreground_floor)
                        speech_run = 0
                        wake_probe.clear_foreground()
                        ring.clear()
                        emit("wake", id=f"{session_id}:{generation}", source="speech-verifier")
                    verify_buffer.clear()
                while not results.empty():
                    stamp, result, error = results.get_nowait()
                    if stamp != generation:
                        continue
                    if error:
                        pending_background=None
                        emit("capture-error", id=f"{session_id}:{generation}", code="recognition", message=error)
                        mode = "wake"
                    elif result.status == "ready":
                        pending_background=None
                        emit("transcript", id=f"{session_id}:{generation}", timing=dict(timing), **result.packet())
                        mode = "paused"
                    elif result.status == "unclear" and (result.review_reason!='background-speech' or not recover_empty):
                        pending_background=None
                        emit("review", id=f"{session_id}:{generation}", **result.packet())
                        mode = "paused"
                    else:
                        if result.review_reason=='background-speech':pending_background=result
                        if recover_empty and wake_confirmed_at is not None and now - wake_confirmed_at < 10 and not retained_audio_lost:
                            # Wake-tail/noise can pass VAD. An empty recognition
                            # must not end the first-command window. Retain ALL
                            # PCM, including speech received during inference.
                            mode = "capture"
                            command_onset(inference_end, now, wake_confirmed_at)
                            emit("capture-resumed", id=f"{session_id}:{generation}", reason="awaiting-command")
                        elif recover_empty and retained_audio_lost:
                            pending_background=None
                            emit("capture-error", id=f"{session_id}:{generation}", code="audio_overflow", message="The microphone audio was interrupted. Please try that again.")
                            mode = "wake"
                        else:
                            if pending_background is not None:
                                emit('review',id=f"{session_id}:{generation}",**pending_background.packet())
                                pending_background=None
                                mode='paused'
                            else:
                                emit("empty", id=f"{session_id}:{generation}", reason="command-timeout" if recover_empty else "no-speech")
                                mode = "wake"
                    if mode != "capture":
                        capture = []
                    detector.reset(now)
                try:
                    block = blocks.get(timeout=.1)
                    if block is None:
                        continue
                    sequence, raw, overflow = block
                    last_block = now
                    stalled_reopens = 0
                except queue.Empty:
                    if now-last_block > 4:
                        # A reopened default microphone that still delivers nothing is a
                        # real failure: hand it to the app's reconnect, as before.
                        if not follow_default or stalled_reopens >= 2:
                            raise sd.PortAudioError("Microphone stopped delivering audio")
                        stalled_reopens += 1
                        reopen_reason = "input-stopped"
                    continue
                if overflow or sequence != next_sequence:
                    # A missing callback or device overflow breaks continuity at
                    # this packet. Neither filter history nor old voiced samples
                    # may be joined to the first block after the gap.
                    pending_background=None
                    wake_probe.clear_foreground()
                    ring.clear()
                    verify_buffer.clear()
                    speech_run = 0
                    detector.reset(now)
                    gate = SpeechGate(gate.noise_floor, gate.foreground_floor)
                    if resampler:
                        resampler = PCMResampler(input_rate)
                    if mode == "processing" and capture_origin == "wake":
                        retained_audio_lost = True
                    if mode in ("candidate", "capture"):
                        if mode == "capture":
                            emit("capture-error", id=f"{session_id}:{generation}", code="audio_overflow", message="The microphone audio was interrupted. Please try that again.")
                        generation += 1
                        mode, capture = "wake", []
                        finish_requested = False
                        command_endpoint = None
                    elif verify_pending and mode != "processing":
                        generation += 1
                next_sequence = sequence + 1
                if resampler:
                    raw = resampler.process(raw)
                if not raw:
                    continue
                if not input_ready:
                    input_ready = True
                    emit("status", state="ready", message="Listening locally for Hey Talby")
                block_start = pcm_position
                pcm_position += len(raw) // 2
                speech_clock=pcm_position/16000
                spoken, rms = gate.classify(raw, capturing=mode in ("candidate", "capture") or mode=='processing' and recover_empty)
                if mode not in ("candidate", "capture", "processing"):
                    wake_probe.observe_foreground(speech_clock,spoken,rms,max(.0012,min(.012,gate.noise_floor*1.4),gate.foreground_floor),pcm_position)
                ring.append(raw)
                if verify_pending and mode not in ("candidate", "capture"):
                    verify_buffer.append(raw)
                if spoken:
                    speech_run += spoken
                    recent_speech = speech_clock
                    last_voice_position = pcm_position
                elif speech_clock-recent_speech > 3:
                    speech_run = 0
                    wake_probe.clear_foreground()
                if now-level_time > .1:
                    emit("level", level=min(1, rms*15) if mode == "capture" else 0)
                    level_time = now
                # Run the cleaner on every block so its stream stays continuous.
                wake_block = wake_cleaner.process(raw)
                if not args.no_wake and detector.process(wake_block, spoken > 0, now) and mode not in ("candidate", "capture"):
                    generation += 1
                    pending_background=None
                    # A keyword hit is a candidate, not permission to execute.
                    # Confirm the exact phrase locally before showing the overlay.
                    # Keep the same bounded four-second pre-roll used by the
                    # speech-verifier path. A late keyword hit must not discard
                    # the earlier 'Hey' from a slowly spoken activation.
                    mode, capture, voiced = "candidate", list(ring), 0
                    wake_probe.clear_foreground()
                    candidate_verify_after = pcm_position
                    capture_origin, finish_requested = "wake", False
                    capture_endpoint = args.endpoint_seconds
                    command_endpoint = None
                    retained_audio_lost = False
                    started = last_voice = now
                elif mode in ("candidate", "capture"):
                    capture.append(raw)
                    if mode == "capture" and not finish_requested:
                        live_preview.enabled = mode_enabled(args.live_preview, "cuda" if enhanced.engine is not None else local_engine.metadata.get("device"), args.language, live_preview.cost)
                        captured_seconds = sum(len(x) for x in capture)/32000
                        if endpoint_generation != generation:
                            # A new capture never inherits the previous one's words.
                            endpoint_generation, voice_until, last_seen_voice = generation, None, 0
                            live_preview.reset(generation)
                            live_preview.give_up()
                            early_final.cancel()
                        # Right after the speaker pauses, decode at once so the pause decision has fresh words.
                        _, covered = live_preview.heard
                        paused = now - last_voice >= 0.2 and voice_until is not None and (covered is None or covered + 0.25 < voice_until)
                        quick = decode_speed["last"] <= 1.2 if decode_speed["last"] is not None else live_preview.enabled
                        # Silence holds no new words, so nothing is decoded then: the model stays free for the final decode.
                        quiet = now - last_voice
                        if quiet >= 0.2 and last_seen_voice >= 1600:
                            turn.ask((generation, last_seen_voice), capture)
                        if quiet >= 0.2 and args.live_preview != "off" and last_seen_voice >= 1600 and early_voice != (generation, last_seen_voice):
                            # The person went quiet: decode for real now, so the words are ready when the pause ends.
                            # Live words still being worked out are older than that and give up.
                            early_voice = (generation, last_seen_voice)
                            early_final.start(generation, *final_request(), then=heard_early(generation, captured_seconds, live_preview.take_over()))
                        elif quiet < 0.2 and early_voice is not None and early_voice[0] == generation and last_seen_voice - early_voice[1] >= 1600:
                            # They went on: the words so far are not the request. Free the model for live words.
                            early_final.cancel()
                        # A preview begun in the silence after the last word would only hold up the real decode.
                        if (quiet < 0.1 or paused) and live_preview.due(captured_seconds, generation, force=paused, probe=args.live_preview != "off" and quick):
                            preview_audio = np.frombuffer(b"".join(capture[-int(12/.08)-2:]), dtype=np.int16).astype(np.float32)/32768
                            live_preview.start(preview_engine, preview_audio, model_lock, generation, publish_preview, args.language, capture_origin == "wake", covered=captured_seconds)
                    if command_endpoint is not None:
                        if pcm_position > command_boundary:
                            command_endpoint.feed(raw[max(0, command_boundary - block_start) * 2:], now)
                        voiced, last_voice = command_endpoint.voiced, command_endpoint.last_voice
                    elif spoken:
                        last_voice = now
                        voiced += spoken
                    if mode == "capture":
                        # Where in the captured audio the last voiced block ended.
                        heard_voiced = command_endpoint.voiced if command_endpoint is not None else voiced
                        if heard_voiced != last_seen_voice:
                            last_seen_voice, voice_until = heard_voiced, sum(len(x) for x in capture)/32000
                        heard_text, covered = live_preview.heard
                        enough = understood[2] if understood[:2] == (generation, heard_text) else None
                        done = turn.heard((generation, last_seen_voice))
                        if command_endpoint is not None:
                            command_endpoint.endpoint_seconds = pause_for(args.endpoint_seconds, heard_text, covered, voice_until, enough=enough, done=done)
                        else:
                            capture_pause = pause_for(capture_endpoint, heard_text, covered, voice_until, adaptive=capture_endpoint == args.endpoint_seconds, enough=enough, done=done)
                    else:
                        capture_pause = capture_endpoint
                    duration_limit = now-started >= args.max_capture_seconds
                    if mode == "capture" and not capture_held:
                        speech_heard = command_endpoint.has_speech if command_endpoint is not None else voiced >= 1600
                        pause_total = command_endpoint.endpoint_seconds if command_endpoint is not None else capture_pause
                        quiet_for = now - last_voice
                        if speech_heard and quiet_for >= 0.2 and pause_ring["voice"] != last_voice and pause_total - quiet_for > 0.1:
                            pause_ring["voice"], pause_ring["waiting"] = last_voice, True
                            emit("endpoint", id=f"{session_id}:{generation}", state="waiting", remaining=round(pause_total - quiet_for, 2))
                        elif pause_ring["waiting"] and quiet_for < 0.2 and pause_ring["voice"] != last_voice:
                            pause_ring["waiting"] = False
                            emit("endpoint", id=f"{session_id}:{generation}", state="speaking")
                    finished = finish_requested or duration_limit or (not capture_held and (command_endpoint.finished(now) if command_endpoint is not None else (voiced >= 1600 and now-last_voice > capture_pause) or (voiced < 1600 and now-started > 6)))
                    if finished and mode == "capture":
                        if not (command_endpoint.has_speech if command_endpoint is not None else voiced>=1600):
                            if pending_background is not None:
                                emit('review',id=f"{session_id}:{generation}",**pending_background.packet())
                                pending_background=None
                                mode='paused'
                            else:
                                emit("empty", id=f"{session_id}:{generation}", reason="followup-timeout" if capture_origin == "followup" else "command-timeout" if command_endpoint is not None and not finish_requested else "no-speech")
                                mode = "wake"
                        else:
                            mode = "processing"
                            inference_end = pcm_position
                            # These words are a request already: looking for "Hey Talby" in them again would only
                            # keep the model from the next one.
                            live_preview.give_up()
                            wake_probe.mark(speech_clock, last_voice_position)
                            wake_probe.clear_foreground()
                            speech_run = 0
                            recover_empty = capture_origin == "wake" and not finish_requested
                            emit("processing", id=f"{session_id}:{generation}", audio_seconds=round(sum(len(x) for x in capture)/32000, 3), duration_limit=duration_limit)
                            replays.append((f"{session_id}:{generation}", b"".join(capture)[-30 * 32000:]))
                            try:
                                audio, from_wake, language_audio, command_audio, foreground_floor = final_request()
                                inference.put_nowait((audio, generation, from_wake, duration_limit, language_audio,command_audio,foreground_floor))
                            except queue.Full:
                                mode = "wake"
                                emit("capture-error", id=f"{session_id}:{generation}", code="busy", message="Speech recognition is still finishing an earlier recording. Please try again in a moment.")
                        if mode != "processing" or not recover_empty:
                            capture = []
                        command_endpoint = None
                        finish_requested = False
                        capture_held = False
                        detector.reset(now)
                    elif mode == "candidate" and now-started > 10:
                        generation += 1
                        pending_background=None
                        mode, capture = "wake", []
                        speech_run = 0
                        wake_probe.clear_foreground()
                        ring.clear()
                elif mode == "processing" and recover_empty:
                    if sum(len(block) for block in capture) + len(raw) <= (args.max_capture_seconds + 10) * 32000:
                        capture.append(raw)
                    else:
                        retained_audio_lost = True
                if mode == "candidate" and not verify_pending and now-started >= .24 and pcm_position >= candidate_verify_after:
                    verify_pending = True
                    wake_probe.mark(speech_clock,last_voice_position)
                    candidate = np.frombuffer(b"".join(capture), dtype=np.int16).astype(np.float32)/32768
                    threading.Thread(target=verify_wake, args=(candidate, generation, pcm_position - len(candidate)), daemon=True).start()
                elif not args.no_wake and mode not in ("candidate", "capture", "processing") and not verify_pending and wake_probe.due(speech_clock,speech_run,recent_speech,last_voice_position):
                    verify_pending = True
                    buffered = np.frombuffer(b"".join(ring), dtype=np.int16).astype(np.float32)/32768
                    verify_buffer.clear()
                    verify_buffer.extend(ring)
                    threading.Thread(target=verify_wake, args=(buffered, generation, pcm_position - len(buffered)), daemon=True).start()
    except Exception as error:
        missing = isinstance(error, ModuleNotFoundError)
        denied = any(word in str(error).lower() for word in ("access denied", "permission", "privacy", "0x80070005"))
        message = "Voice dependencies are missing. Run Setup Voice." if missing else "Microphone access is blocked. Enable microphone access for desktop apps in Windows Settings, then enable voice again." if denied else "Microphone unavailable. Talby will retry the local connection; check that a microphone is connected and permitted in Windows."
        emit("error", code="dependencies" if missing else "permission" if denied else "microphone", recoverable=not (missing or denied), message=message)
        sys.exit(1)

if __name__ == "__main__":
    main()
