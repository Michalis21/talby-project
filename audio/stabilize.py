"""Keeps live words steady while the person is still speaking. Display only.

Each preview decodes the audio heard so far, and a new decode can change words
that were already on screen. Showing every raw decode makes the pill text jump.
This applies the local-agreement rule used by streaming Whisper systems: a word
becomes *stable* once two consecutive decodes agree on it, and stable words are
never taken back. Words after the agreed prefix are *tentative* and may change.

Previews only decode the most recent seconds of a long capture, so a new
hypothesis may start partway through what is already stable. The hypothesis is
aligned to the end of the stable words before agreement is checked.

None of this reaches command parsing: the final transcript of the whole capture
is decoded separately and replaces the live words.
"""
import re

_EDGE = re.compile(r"^[^\w]+|[^\w]+$", re.UNICODE)
ALIGN_WORDS = 6   # how many trailing stable words are used to find where a windowed decode continues
MAX_STABLE = 400  # words; a capture this long is far past any preview window


def _key(word):
    return _EDGE.sub("", word.lower())


class Stabilizer:
    def __init__(self):
        self.reset()

    def reset(self):
        self.stable = []      # words, as last spelled by an agreeing decode
        self._previous = []   # tail of the previous hypothesis (after the stable words)

    def _continuation(self, words, windowed):
        """Index in words where text after the stable words begins."""
        if not self.stable:
            return 0
        keys = [_key(w) for w in words]
        stable_keys = [_key(w) for w in self.stable]
        if not windowed:
            # A full decode should restate the stable words first. Count how many it does.
            n = 0
            while n < min(len(keys), len(stable_keys)) and keys[n] == stable_keys[n]:
                n += 1
            if n == len(stable_keys):
                return n
        # Find the longest run of trailing stable words inside the hypothesis.
        for size in range(min(ALIGN_WORDS, len(stable_keys)), 0, -1):
            tail = stable_keys[-size:]
            if size == 1 and len(tail[0]) < 3:
                continue  # one short word ("a", "to") is not enough to align on
            for start in range(len(keys) - size, -1, -1):
                if keys[start:start + size] == tail:
                    return start + size
        # No overlap: the decode disagrees with the stable words. Keep them and treat
        # only words past their length as new, so nothing already agreed disappears.
        return len(words) if windowed else min(len(words), len(stable_keys))

    def update(self, text, windowed=False):
        """Feed one preview decode. Returns (stable_text, tentative_text)."""
        words = str(text or "").split()
        if words and words[0] == "…":
            words, windowed = words[1:], True
        elif words and words[0].startswith("…"):
            words[0], windowed = words[0][1:], True
        start = self._continuation(words, windowed)
        if start and self.stable and _key(words[start - 1]) == _key(self.stable[-1]):
            # The newest decode restates the last stable word: take its punctuation and
            # casing ("Spotify." becomes "Spotify" once "and play" follows). Same word.
            self.stable[-1] = words[start - 1]
        tail = words[start:]
        agreed = 0
        while agreed < min(len(tail), len(self._previous)) and _key(tail[agreed]) == _key(self._previous[agreed]) and _key(tail[agreed]):
            agreed += 1
        self.stable.extend(tail[:agreed])
        if len(self.stable) > MAX_STABLE:
            self.stable = self.stable[-MAX_STABLE:]
        self._previous = tail[agreed:]
        return " ".join(self.stable), " ".join(self._previous)


def rewrites(shown_before, shown_after):
    """Characters of on-screen text that a new display replaced (0 when it only appends)."""
    n = 0
    limit = min(len(shown_before), len(shown_after))
    while n < limit and shown_before[n] == shown_after[n]:
        n += 1
    return len(shown_before) - n
