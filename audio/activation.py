"""Streaming activation primitives, testable without a microphone."""
from pathlib import Path
import re
import time
import math
from collections import deque

THRESHOLDS = {"low": 1e-18, "balanced": 1e-24, "high": 1e-30}
WAKE_NAME_PATTERN=r"(?:talby|talbi|talbee|tallby|tall\s*bee|tal\s*bee|tell\s*bee|tolby|τάλμπι|ταλμπι|τάλμπυ|ταλμπυ|τάλμπη|ταλμπη|τόλμπι|τολμπι)"
WAKE_GREETING_PATTERN=r"(?:hey|hi|γειά|γεια|έι|ει|χέι|χεϊ)"
WAKE_NAME=re.compile(r"\b"+WAKE_NAME_PATTERN+r"\b",re.IGNORECASE)
WAKE_TEXT = re.compile(r"\b"+WAKE_GREETING_PATTERN+r"[,\s]+"+WAKE_NAME_PATTERN+r"\b[,!.:—\s-]*",re.IGNORECASE)
# Same greeting/name spellings as WAKE_TEXT; the greeting is optional here only
# for trimming automatic wake captures, never for authorizing a wake.
WAKE_PREFIX=re.compile(r"^\s*(?:"+WAKE_GREETING_PATTERN+r"[,\s]+)?"+WAKE_NAME_PATTERN+r"(?=[\s,!.:—-]|$)[\s,!.:—-]*",re.IGNORECASE)

def has_wake_phrase(text):
    return bool(WAKE_TEXT.search(text))

def has_wake_name(text):
    # Retry eligibility only. The name alone NEVER authorizes activation.
    return bool(WAKE_NAME.search(text))

def wake_word_end(segments, duration):
    """End of a locally verified activation with checked word alignment.

    Original PCM is retained; this boundary separates wake/pre-roll from the
    complete subsequent command, without cutting pauses or individual words.
    Missing/invalid alignment never becomes permission to guess a boundary.
    """
    words = []
    for segment in segments:
        if segment.avg_logprob <= -1.2 or segment.no_speech_prob >= .8:
            continue
        for word in segment.words or []:
            value = word.word.strip()
            if not value:
                continue
            if not all(isinstance(x, (float, int)) and math.isfinite(x) for x in (word.start, word.end)) or not 0 <= word.start <= word.end <= duration + .08:
                return None
            words.append((value, min(duration, word.end)))
    text = " ".join(value for value, _ in words)
    match = WAKE_TEXT.search(text)
    if not match:
        return None
    end = match.start() + len(match.group().rstrip(",!.:— \t\r\n-"))
    offset = 0
    for value, timestamp in words:
        offset += len(value)
        if offset >= end:
            return timestamp
        offset += 1
    return None

def strip_wake_phrase(text, allow_context=False):
    # Manual dictation only strips a leading activation. Automatic wake capture may
    # include pre-roll, so trim through the FIRST wake, preserving later mentions.
    match = WAKE_TEXT.search(text) if allow_context else WAKE_TEXT.match(text.lstrip())
    if match:
        source = text if allow_context else text.lstrip()
        return source[match.end():].strip()
    if not allow_context:
        return text.strip()
    return WAKE_PREFIX.sub("", text).strip()

def wake_boundary_complete(ending, duration):
    """A word aligned to the live buffer edge may still be spoken.

    Require two80ms capture frames after its aligned end before committing the
    boundary. This requests more ORIGINAL context, never shifts a timestamp or
    removes early command words. In particular, 'Talby' must not leave its final
    syllable to be interpreted as a new command while the user pauses.
    """
    return all(isinstance(value,(int,float)) and math.isfinite(value) for value in (ending,duration)) and 0<=ending<=duration and duration-ending>=.16-1e-9

def make_decoder(sensitivity="balanced"):
    from pocketsphinx import Decoder, get_model_path
    decoder = Decoder(hmm=str(Path(get_model_path()) / "en-us" / "en-us"), lm=None, samprate=16000, kws_threshold=THRESHOLDS[sensitivity], loglevel="ERROR")
    for i, pronunciation in enumerate(["T AE L B IY", "T AO L B IY", "T AA L B IY", "T AA L B IH"]):
        decoder.add_word("talby" if i == 0 else f"talby({i+1})", pronunciation, False)
    decoder.add_keyphrase("talby-wake", "hey talby")
    decoder.activate_search("talby-wake")
    decoder.start_utt()
    return decoder

class WakeDetector:
    def __init__(self, sensitivity="balanced"):
        self.decoder = make_decoder(sensitivity)
        self.cooldown_until = 0
        self.reset_time = time.monotonic()

    def reset(self, now):
        self.decoder.end_utt()
        self.decoder.start_utt()
        self.reset_time = now

    def process(self, block, speech=False, now=None):
        now = time.monotonic() if now is None else now
        self.decoder.process_raw(block, False, False)
        if self.decoder.hyp() is not None and now >= self.cooldown_until:
            self.reset(now)
            self.cooldown_until = now + 1.6
            return True
        if now - self.reset_time > 18 and not speech:
            self.reset(now)
        return False

class SpeechGate:
    def __init__(self, noise_floor=.002, foreground_floor=0):
        import webrtcvad
        self.vad = webrtcvad.Vad(2)
        self.pending = b""
        self.noise_floor = max(.0001, min(.02, noise_floor)) if math.isfinite(noise_floor) else .002
        self.ambient = deque(maxlen=75)
        self.foreground_floor = max(0, min(1, foreground_floor)) if math.isfinite(foreground_floor) else 0

    def classify(self, block, capturing=False):
        import numpy as np
        samples = np.frombuffer(block, dtype=np.int16).astype(np.float32) / 32768
        rms = float(np.sqrt(np.mean(samples * samples))) if samples.size else 0
        self.pending += block
        spoken = 0
        while len(self.pending) >= 640:
            frame, self.pending = self.pending[:640], self.pending[640:]
            if self.vad.is_speech(frame, 16000):
                spoken += 320
        if not capturing and not spoken:
            self.noise_floor = .98 * self.noise_floor + .02 * rms
        if not capturing:
            # Background speech is still background. Tracking only VAD-negative
            # blocks makes a television an unlimited recording trigger. Freeze
            # this rolling estimate during capture so the user's own command
            # cannot teach the gate to reject the remainder of that command.
            self.ambient.append(rms)
            if len(self.ambient) >= 12:
                self.foreground_floor = float(np.quantile(self.ambient, .6)) * 1.7
        threshold = max(.0012, min(.012, self.noise_floor * 1.4))
        if capturing:
            threshold = max(threshold, self.foreground_floor)
        return spoken if rms >= threshold else 0, rms

class WakeProbe:
    """Rate-limit continuous checks but retry the completed speech tail once.

    A partial-word rejection must not consume the only check of a short wake.
    This schedules verification only; it never authorizes a wake by itself.
    """
    def __init__(self, interval=3):
        self.interval=interval
        self.last_at=float('-inf')
        self.last_voice_position=-1
        self.foreground_samples=0
        self.foreground_at=float('-inf')
        self.foreground_position=-1
        self.context_retries=0

    def clear_foreground(self):
        self.foreground_samples=0
        self.foreground_at=float('-inf')
        self.foreground_position=-1
        self.context_retries=0

    def retry_context(self):
        # A name-only/edge-aligned result can need later original PCM. Bound
        # this to two extra checks per speech episode, with due()'s normal
        # spacing. Never loosen the exact wake phrase to accept the name alone.
        if self.context_retries>=2:return False
        self.context_retries+=1
        self.last_voice_position=-1
        return True

    def observe_foreground(self, now, spoken, rms, threshold, position):
        if not all(math.isfinite(value) for value in (now,rms,threshold)) or now<self.foreground_at:
            self.clear_foreground()
            return
        if now-self.foreground_at>3:
            self.foreground_samples=0
        if spoken>0 and rms>=threshold and position>self.foreground_position:
            self.foreground_samples+=spoken
            self.foreground_at=now
            self.foreground_position=position

    def mark(self, now, voice_position):
        self.last_at=now
        self.last_voice_position=voice_position

    def due(self, now, voiced_samples, voice_at, voice_position):
        # A television may keep ordinary VAD positive after the user finishes
        # the wake phrase. Its quieter speech must not postpone the completed
        # foreground-tail check until the next three-second periodic probe.
        # This schedules verification only: exact local phrase/alignment checks
        # still authorize every wake, with the unchanged original audio.
        if self.foreground_samples>=8000 and 0<=now-self.foreground_at<=3:
            voiced_samples,voice_at,voice_position=self.foreground_samples,self.foreground_at,self.foreground_position
        if voiced_samples<8000 or voice_position<=self.last_voice_position:
            return False
        quiet=now-voice_at
        if quiet<0 or quiet>3 or now<self.last_at:
            return False
        periodic=quiet<.24 and now-self.last_at>=self.interval
        settled=.24<=quiet<=3 and now-self.last_at>=.6
        if not (periodic or settled):
            return False
        self.mark(now,voice_position)
        return True

class CommandEndpoint:
    """Counts command speech independently of activation audio in one stream."""
    def __init__(self, confirmed_at, endpoint_seconds=1.4, wait_seconds=10, gate=None, minimum_voiced=1600):
        if not isinstance(minimum_voiced,int) or not 1600<=minimum_voiced<=8000:raise ValueError('Invalid speech onset minimum.')
        self.confirmed_at = confirmed_at
        self.endpoint_seconds = endpoint_seconds
        self.wait_seconds = wait_seconds
        self.gate = gate if gate is not None else SpeechGate()
        self.minimum_voiced=minimum_voiced
        self.voiced = 0
        self.last_voice = confirmed_at

    def feed(self, block, now):
        spoken, _ = self.gate.classify(block, capturing=True)
        if spoken:
            self.voiced += spoken
            self.last_voice = now

    @property
    def has_speech(self):
        return self.voiced >= self.minimum_voiced

    def finished(self, now):
        # The first callback can contain less than the 100ms submission threshold.
        # Speech already starting at the deadline gets the normal end-of-utterance
        # interval to mature; a short noise burst still ends without a transcript.
        quiet = now - self.last_voice > self.endpoint_seconds
        return (self.has_speech and quiet) or (not self.has_speech and now - self.confirmed_at > self.wait_seconds and (self.voiced == 0 or quiet))
