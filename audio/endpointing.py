"""Decides how long a pause ends a spoken command.

A fixed silence timer forces a trade: short and it cuts people off mid-thought,
long and every command waits. Talby knows its own command language, so the live
words (the display-only preview) are used as a hint:

* a short, complete command ("open Spotify", "set a timer for 5 minutes",
  "volume up") ends after a brief pause (FAST seconds);
* words that promise more ("open Spotify and", "set a timer for", "um")
  get a longer pause (SLOW seconds) so the sentence is not cut in half;
* anything else keeps the configured pause.

The hint only shortens the wait when the preview covers the speech up to its
last voiced moment; stale or missing words never shorten it. The final
transcript is still decoded from the whole capture, so the preview can never
change what is executed, only when listening stops.
"""
import re

FAST = 0.6          # pause after a complete command
SLOW = 2.2          # pause after words that promise more
COVER_SLACK = 0.25  # the preview may end this much before the last voiced audio

_FILLER_END = re.compile(
    r"(?:^|\s)(?:and|or|but|then|so|because|the|a|an|to|for|with|of|in|on|at|from|into|my|your|this|that|"
    r"um+|uh+|erm+|hmm+|like|also|plus|και|ή|αλλά|μετά|να|το|τη|την|τον|τα|στο|στη|στην|στον|για|με|από|μου|εε+|εμ+)$")

_NUMBER = r"(?:\d+(?:[.,]\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|forty-five|sixty|half an?)"
_UNIT = r"(?:seconds?|secs?|minutes?|mins?|hours?|hrs?)"
_GREEK_NUMBER = r"(?:\d+|ένα|μία|μια|δύο|τρία|πέντε|δέκα|είκοσι|τριάντα|μισή)"
_GREEK_UNIT = r"(?:δευτερόλεπτα|δευτερόλεπτο|λεπτά|λεπτό|ώρες|ώρα)"

# Short commands that are complete on their own. Deliberately narrow: a miss only
# keeps the normal pause, but a false hit would cut a sentence short.
_COMPLETE = [re.compile(p) for p in (
    r"^(?:please )?(?:open|launch) (?:the )?[\w.+'-]+(?: [\w.+'-]+){0,2}$",
    r"^(?:please )?(?:set|start) (?:a |an )?(?:timer|countdown) for " + _NUMBER + r" " + _UNIT + r"$",
    r"^(?:please )?(?:set |start )?(?:a |an )?" + _NUMBER + r"[ -]" + _UNIT.replace("s?", "") + r" timer$",
    r"^remind me in " + _NUMBER + r" " + _UNIT + r" to [\w' ]{2,60}$",
    r"^(?:turn (?:the )?(?:volume|sound|it) (?:up|down)|volume (?:up|down)|louder|quieter|mute|unmute|mute (?:the )?sound)$",
    r"^(?:set (?:the )?)?volume (?:to )?\d{1,3}(?: ?%| percent)?$",
    r"^(?:next|previous) (?:song|track)$|^(?:skip|pause|resume|play)(?: (?:the )?(?:music|song|track|this song))?$",
    r"^(?:take a )?screenshot$|^take a screenshot$",
    r"^(?:lock (?:my |the )?(?:computer|pc|screen|laptop))$",
    r"^what(?:'s| is) the (?:weather|time|date)(?: today| tomorrow| now)?$|^what time is it$",
    r"^(?:cancel|stop) (?:the |my |all )?timers?$|^(?:cancel|never ?mind|stop listening)$",
    r"^(?:minimi[sz]e|maximi[sz]e|close) (?:the )?[\w.+'-]+(?: window)?$",
    r"^(?:άνοιξε|ανοιξε) (?:το |την |τον |τα )?[\w.+'-]+(?: [\w.+'-]+)?$",
    r"^(?:βάλε |βαλε )?χρονόμετρο (?:για )?" + _GREEK_NUMBER + r" " + _GREEK_UNIT + r"$",
    r"^(?:δυνάμωσε|χαμήλωσε|σίγαση)(?: (?:την ένταση|τον ήχο))?$|^(?:επόμενο|προηγούμενο) τραγούδι$",
)]


def normalize(text):
    text = str(text or "").lower().strip()
    text = re.sub(r"^(?:hey|hi|γεια)[,\s]+(?:talby|τάλμπι)[,.:!\s]*", "", text)
    text = re.sub(r"^(?:ok(?:ay)?|so|um+|uh+|εντάξει)[,.\s]+", "", text)
    text = re.sub(r"[,.!?;…]+$", "", text).strip()
    return re.sub(r"\s+", " ", text)


def classify(text):
    """'complete', 'continues' or 'open' for the words heard so far."""
    raw = str(text or "").strip()
    if not raw:
        return "open"
    if raw.endswith((",", "…", "-")):
        return "continues"
    words = normalize(raw)
    if not words:
        return "open"
    if _FILLER_END.search(words):
        return "continues"
    if len(words) <= 60 and any(p.match(words) for p in _COMPLETE):
        return "complete"
    return "open"


def pause_for(base, text, covered_until, voice_until, adaptive=True):
    """Seconds of quiet that end this capture.

    base: the configured pause. text: the latest preview words. covered_until and
    voice_until are positions in the captured audio (seconds): the end of the
    audio the preview decoded and the end of the last voiced block.
    """
    if not adaptive:
        return base
    kind = classify(text)
    if kind == "continues":
        return max(base, SLOW)
    fresh = covered_until is not None and voice_until is not None and covered_until + COVER_SLACK >= voice_until
    if kind == "complete" and fresh:
        return min(base, FAST)
    return base
