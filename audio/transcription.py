"""Provider-neutral finalized transcription contract for the native PCM pipeline.

Log probabilities below are raw Whisper diagnostics, not calibrated confidence.
No low-quality segment is silently removed from the original utterance.
"""
from dataclasses import dataclass, replace
from collections import Counter
from typing import Protocol
import re
import math
from activation import strip_wake_phrase

def foreground_alignment(segments,audio,threshold,sample_rate=16000):
    """Acoustic evidence only; never rewrite or remove individual quiet words.

    A loud wake tail can trigger endpointing while ASR reads a quieter TV. Reject
    background-dominated words when most miss the observed foreground level.
    A consistent foreground majority retains ALL words, including quiet negation.
    Missing alignment is unknown, never proof that background is foreground.
    """
    import numpy as np
    if not math.isfinite(threshold) or threshold<=0:return None
    observed=0;foreground=0
    for segment in segments:
        for word in getattr(segment,'words',None) or []:
            start,end=getattr(word,'start',None),getattr(word,'end',None)
            if not all(isinstance(value,(int,float)) and math.isfinite(value) for value in (start,end)) or not 0<=start<end<=len(audio)/sample_rate+.08:continue
            region=audio[max(0,round((start-.04)*sample_rate)):min(len(audio),round((end+.04)*sample_rate))]
            if len(region)<80:continue
            observed+=1
            if float(np.sqrt(np.mean(region*region)))>=threshold*.65:foreground+=1
    return foreground*2>=observed if observed else None

@dataclass(frozen=True)
class TranscriptResult:
    status: str
    text: str
    language: str | None
    segment_count: int
    uncertain_segments: int
    original_text: str = ""
    review_reason: str | None = None
    alternative: dict | None = None
    language_source: str = "full-utterance"
    audio_region: str = "full-utterance"

    def packet(self):
        return {"status": self.status, "text": self.text, "language": self.language,
                "segment_count": self.segment_count, "uncertain_segments": self.uncertain_segments,
                "original_text": self.original_text, "review_reason": self.review_reason,
                "alternative": self.alternative, "language_source": self.language_source,"audio_region":self.audio_region}

# Phrases Whisper is known to produce from silence or noise (subtitle credits
# learned from training data). STRONG ones are never a real command; WEAK ones
# count only when the decoder itself doubted the audio.
STRONG_HALLUCINATIONS = (
    "thanks for watching", "thank you for watching", "thank you so much for watching",
    "please subscribe", "like and subscribe", "subtitles by the amara org community",
    "transcribed by", "ευχαριστώ που παρακολουθήσατε", "υπότιτλοι amara",
    "υπότιτλοι από την κοινότητα amara org",
)
WEAK_HALLUCINATIONS = {"thank you", "thanks", "you", "bye", "bye bye", "thank you very much",
                       "ευχαριστώ", "ευχαριστώ πολύ"}


def is_hallucination(text, parts):
    # Sound tags and symbols only: "[Music]", "(upbeat music)", "[BLANK_AUDIO]", "♪♪", "...".
    if not re.sub(r"\[[^\]]{0,40}\]|\([^)]{0,40}\)|\*[^*]{0,40}\*|[^\w]", "", text):
        return True
    folded = " ".join(re.sub(r"[^\w\s]", " ", text.casefold()).split())
    if not folded:
        return True
    if any(folded == p or (folded.startswith(p) and len(folded) <= len(p) + 12) for p in STRONG_HALLUCINATIONS):
        return True
    if folded in WEAK_HALLUCINATIONS and parts:
        return all(getattr(s, "no_speech_prob", 0) > .5 or getattr(s, "avg_logprob", 0) < -.7 for s in parts)
    return False


def finalize_transcript(segments, language=None, wake_capture=False):
    parts = list(segments)
    original = " ".join(s.text.strip() for s in parts if isinstance(s.text, str)).strip()
    text = strip_wake_phrase(original, allow_context=wake_capture)
    uncertain = sum(1 for s in parts if s.avg_logprob < -1.2 or (s.no_speech_prob > .8 and s.avg_logprob < -.5) or getattr(s,'compression_ratio',0)>2.8)
    tokens=re.findall(r"\w+",text.casefold(),re.UNICODE)
    repetition=len(tokens)>=8 and max(Counter(tokens).values(),default=0)>=max(4,len(tokens)*.6)
    # The model sometimes writes a short request in capitals only. Typed as dictation, that would be shouting.
    letters = [c for c in text if c.isalpha()]
    if len(tokens) >= 2 and len(letters) >= 8 and all(c.isupper() for c in letters):
        text = text.capitalize()
    if text and is_hallucination(text, parts):
        # Whisper invents these closings on silence and noise. Treat them as no
        # speech so they never become a command or dictated text.
        return TranscriptResult("empty", "", language, len(parts), uncertain, original[:8000], review_reason="hallucination")
    if not text:
        status = "empty"
    elif uncertain or repetition or len(text) > 8000:
        status = "unclear"
    else:
        status = "ready"
    return TranscriptResult(status, text[:8000], language, len(parts), uncertain, original[:8000],review_reason="repetition" if repetition else None)

def language_conflict(result, preferred):
    """A review policy, not a language classifier or calibrated confidence score."""
    if not result.text:
        return False
    if not result.language or result.language not in preferred:
        return True
    # Script consistency supplements provider metadata; it never assigns a language.
    arabic = len(re.findall(r"[\u0600-\u06ff\u0750-\u077f]", result.text))
    letters = sum(c.isalpha() for c in result.text)
    return result.language in ("el", "en") and arabic >= 3 and arabic > letters / 2


class SpeechDecoder(Protocol):
    """The two operations ECHO needs from a local recognition adapter."""
    def detect_language(self, audio, **options): ...
    def transcribe(self, audio, **options): ...


COMMAND_HINTS = "Talby, Chrome, Spotify, Calculator, Notepad, PowerPoint, Excel, PDF, Google Calendar, YouTube, χρονόμετρο"
def decode_options():
    return {"beam_size": 5, "temperature": 0, "vad_filter": True,
            "condition_on_previous_text": False,
            "vad_parameters": {"min_silence_duration_ms": 350, "speech_pad_ms": 250}}


MAX_HINT_CHARS = 300


def hint_text(words):
    """The person's own word list as one recognizer hint, bounded for Whisper's prompt."""
    hints, size = [], 0
    for word in words or ():
        if not isinstance(word, str):
            continue
        word = " ".join(word.replace(",", " ").split())
        if not word or len(word) > 60 or "<" in word or ">" in word or word in hints:
            continue
        if size + len(word) + 2 > MAX_HINT_CHARS:
            break
        hints.append(word)
        size += len(word) + 2
    return ", ".join(hints) or None


def _folded(text):
    return " ".join(re.sub(r"[^\w\s]", " ", text.casefold()).split())


def echoes_hints(text, hotwords):
    """Whisper can repeat its prompt on noise. A transcript that is the hint list is not speech."""
    if not text or not hotwords:
        return False
    hints = [_folded(word) for word in hotwords.split(",") if _folded(word)]
    return len(hints) >= 2 and " ".join(hints) in _folded(text)


def recognize_pcm(engine: SpeechDecoder, audio, *, language="auto", preferred=("el", "en"),
                  wake_capture=False, language_audio=None, command_audio=None, foreground_floor=0,
                  hotwords=None):
    """Decode the verified command region where available and preserve the primary text.

    hotwords are the person's own dictionary words (see hint_text). They bias the
    primary decode toward those spellings; a transcript that only echoes them is
    sent for review instead of being used.
    """
    command_region = wake_capture and command_audio is not None and len(command_audio) >= 1600
    transcription_audio = command_audio if command_region else audio
    detected, ranked, language_source = None, None, "full-utterance"
    if language == "auto" and language_audio is not None and len(language_audio) >= 1600:
        try:
            detected, _, ranked = engine.detect_language(language_audio, vad_filter=True, language_detection_segments=2)
            language_source = "command-audio"
        except Exception:
            # The provider can still detect the language during the full decode.
            detected, ranked = None, None
    options = decode_options()
    if hotwords:
        options["hotwords"] = hotwords
    segments, info = engine.transcribe(transcription_audio, language=detected if language == "auto" else language,
                                       word_timestamps=foreground_floor > 0, **options)
    segments = list(segments)
    result = replace(finalize_transcript(segments, getattr(info, "language", None), wake_capture and not command_region),
                     language_source=language_source, audio_region="verified-command" if command_region else "full-utterance")
    if language_conflict(result, preferred):
        alternative = None
        if language == "auto" and result.language not in preferred:
            candidates = [(code, probability) for code, probability in
                          (ranked or getattr(info, "all_language_probs", None) or []) if code in preferred]
            if candidates:
                try:
                    # Product vocabulary helps the alternative only. It is shown for
                    # review, and can never cause an automatic action.
                    retry, retry_info = engine.transcribe(transcription_audio,
                        language=max(candidates, key=lambda item: item[1])[0],
                        hotwords=COMMAND_HINTS, **decode_options())
                    recovered = finalize_transcript(retry, getattr(retry_info, "language", None), wake_capture and not command_region)
                    if recovered.text:
                        alternative = {"text": recovered.text, "language": recovered.language, "status": recovered.status}
                except Exception:
                    pass
        result = replace(result, status="unclear", review_reason="language-conflict", alternative=alternative)
    if result.text and result.status == "ready" and echoes_hints(result.text, hotwords):
        result = replace(result, status="unclear", review_reason="repetition")
    if result.text and foreground_floor > 0:
        evidence = foreground_alignment(segments, transcription_audio, foreground_floor)
        if evidence is False:
            result = replace(result, status="unclear", review_reason="background-speech")
        elif evidence is None:
            result = replace(result, status="unclear", review_reason="alignment-unavailable")
    return result

def word_error_rate(reference, hypothesis):
    """Levenshtein WER for explicit reference fixtures; no recognition quality is inferred."""
    normalize = lambda value: re.findall(r"\w+", value.casefold(), re.UNICODE)
    ref, hyp = normalize(reference), normalize(hypothesis)
    row = list(range(len(hyp)+1))
    for i, a in enumerate(ref, 1):
        nxt = [i]
        for j, b in enumerate(hyp, 1):
            nxt.append(min(nxt[-1]+1, row[j]+1, row[j-1]+(a != b)))
        row = nxt
    return row[-1]/len(ref) if ref else (0.0 if not hyp else None)
