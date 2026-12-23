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

# Pause after a complete command. 0.6 cut "Set a timer for twenty minutes. No, never mind." in half in the
# real app (22 Dec 2026). The words are ready before the pause ends, so this is also the whole wait.
FAST = 0.9
# The least the app may ask for, and only for controls that are done and undone in a moment ("Mute the sound").
QUICK = 0.5
SLOW = 2.2          # pause after words that promise more
PATIENT = 1.7       # pause when the voice trails off mid-thought (turn_model.py)
# Only a very clear "not finished" may slow things: Windows voices scored some whole commands under 0.2.
TRAILING, SETTLED = 0.05, 0.9   # how sure the model must be: that they are not finished, or that they are
COVER_SLACK = 0.25  # the preview may end this much before the last voiced audio

_FILLER_END = re.compile(
    r"(?:^|\s)(?:and|or|but|then|so|because|the|a|an|to|for|with|of|in|on|at|from|into|my|your|this|that|"
    r"um+|uh+|erm+|hmm+|like|also|plus|actually|wait|no|nope|sorry|instead|except|rather|about|named|called|titled|saying|says|than|until|after|before|if|when|where|which|who|whether|"
    r"και|ή|αλλά|μετά|όχι|οχι|άκυρο|ακυρο|περίμενε|περιμενε|εκτός|να|το|τη|την|τον|τα|στο|στη|στην|στον|για|με|από|μου|εε+|εμ+)$")

# A verb that still needs its object: "open", "remind me", "search". Ends never come
# this early, so the speaker gets the longer pause to finish.
_NEEDS_OBJECT = re.compile(
    r"^(?:(?:can|could|would) you |please )?(?:open|launch|close|search|find|look up|email|message|text|call|write|type|remind me|"
    r"translate|summari[sz]e|explain|rewrite|create|make|move|set|turn|add|show me|tell me|go to|switch to|άνοιξε|ανοιξε|βάλε|βαλε|βρες|κλείσε)$")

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
    r"^what(?:'s| is) the weather (?:in|for) [\w'-]+(?: [\w'-]+){0,2}(?: today| tomorrow| now| this weekend)?$",
    r"^what time is it (?:in|for) [\w'-]+(?: [\w'-]+){0,2}$",
    r"^show (?:me )?(?:my |the )?(?:timers|notes|tasks|snippets|reminders|desktop|clipboard history|alarms)$",
    r"^(?:read (?:it|that|this) (?:aloud|out loud)|repeat(?: that)?|say (?:that|it) again)$",
    r"^(?:start|stop|reset|pause) (?:a |the )?stopwatch$|^what(?:'s| is) playing(?: now)?$",
    r"^add " + _NUMBER + r" " + _UNIT + r" to (?:the |my )?timer$",
    r"^(?:βάλε |βαλε )?χρονόμετρο (?:για )?" + _GREEK_NUMBER + r" " + _GREEK_UNIT + r"$",
    r"^(?:δυνάμωσε|χαμήλωσε|σίγαση)(?: (?:την ένταση|τον ήχο))?$|^(?:επόμενο|προηγούμενο) τραγούδι$",
)]


# Finished commands that end on a small word ("turn the Wi-Fi on", "zoom in", "undo that") and the
# everyday ones said dozens of times a day. Checked before the words that promise more.
_SWITCH = r"(?:wi-?fi|bluetooth|dark mode|night light|lights|sound|volume|music)"
_WHOLE = [re.compile(p) for p in (
    r"^(?:please )?(?:turn|switch) (?:the |my )?" + _SWITCH + r" (?:on|off)$",
    r"^(?:please )?(?:turn|switch) (?:on|off) (?:the |my )?(?:wi-?fi|bluetooth|dark mode|night light)$",
    r"^(?:please )?(?:zoom (?:in|out)|(?:undo|copy|delete|scratch) that|paste|press enter)$",
    r"^(?:please )?(?:scroll (?:up|down|to the (?:top|bottom))|go (?:back|forward|to the (?:top|bottom))|close this tab|new tab|refresh(?: the page)?)$",
    r"^(?:please )?(?:show my downloads|read my notes|show numbers|click \d{1,2}|pause the video|make it (?:a bit )?(?:louder|quieter))$",
    r"^(?:is the (?:wi-?fi|bluetooth) on|is (?:wi-?fi|bluetooth) on|what's on my clipboard)$",
)]


# A duration that still lacks its unit ("set a timer for twenty", "in 5"): the speaker is mid-number.
_NUMBER_NO_UNIT = re.compile(r"\b(?:for|in) (?:\d+(?:[.,]\d+)?|a|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|forty-five|sixty|half|"
                             r"\d+ (?:and|point) (?:a half|\d+))$")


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
    if any(p.match(words) for p in _WHOLE):
        return "complete"
    if _FILLER_END.search(words) or _NEEDS_OBJECT.match(words) or _NUMBER_NO_UNIT.search(words):
        return "continues"
    if len(words) <= 60 and any(p.match(words) for p in _COMPLETE):
        return "complete"
    return "open"


def pause_for(base, text, covered_until, voice_until, adaptive=True, enough=None, done=None):
    """Seconds of quiet that end this capture.

    base: the configured pause. text: the latest preview words. covered_until and
    voice_until are positions in the captured audio (seconds): the end of the
    audio the preview decoded and the end of the last voiced block. enough: the
    pause the app asked for after understanding these exact words as a whole request.
    done: how likely the sound of the voice is finished (turn_model.py), for this very quiet moment.

    The voice alone may lengthen the wait, but shortens it only with fresh words that do not promise more, and
    never below FAST.
    """
    if not adaptive:
        return base
    kind = classify(text)
    if kind == "continues":
        return max(base, SLOW)
    fresh = covered_until is not None and voice_until is not None and covered_until + COVER_SLACK >= voice_until
    if fresh and enough is not None:
        return min(base, max(QUICK, enough))
    if done is not None and done < TRAILING and kind != "complete":
        return max(base, PATIENT)
    if fresh and (kind == "complete" or done is not None and done > SETTLED and normalize(text)):
        return min(base, FAST)
    return base
