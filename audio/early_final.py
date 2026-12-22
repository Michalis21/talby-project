"""Have the answer to "what did they say?" ready before the pause is over.

A request ends when the person has been quiet for a while (0.6 to 1.4 seconds). Decoding used to start only
after that wait. Here the final decode, the same one with the same settings, starts as soon as the person goes
quiet. If they really were finished, its result is used and the words are there the moment the pause ends. If
they go on, it is thrown away and the complete recording is decoded as always. A decode that has become useless
gives up at its next step instead of keeping the model from the one that counts.

Quiet words count too: the result is used only when a separate, more sensitive speech check finds nothing at all
in the audio recorded after it was taken. A whispered "no" at the end is never skipped.
"""
import threading

import numpy as np

from window import GaveUp

FRAME = 320          # 20 ms at 16 kHz
VOICED_FRAMES = 2    # this many speech-like frames in the rest means: listen to everything again


def has_speech(samples, floor=.0006):
    """True when the audio may hold even quiet speech. Strict on purpose: a wrong yes only costs one decode."""
    import webrtcvad
    vad, hits = webrtcvad.Vad(1), 0
    pcm = (np.clip(samples, -1, 1) * 32767).astype(np.int16)
    for at in range(0, len(pcm) - FRAME + 1, FRAME):
        frame = pcm[at:at + FRAME]
        if float(np.sqrt(np.mean((frame / 32768.0) ** 2))) >= floor and vad.is_speech(frame.tobytes(), 16000):
            hits += 1
            if hits >= VOICED_FRAMES:
                return True
    return False


class EarlyFinal:
    def __init__(self, recognize, speech=has_speech):
        self.recognize, self.speech = recognize, speech
        self.generation = None
        self.length = 0
        self.result = None
        self.done = threading.Event()
        self.unwanted = threading.Event()

    def start(self, generation, audio, *rest, then=None):
        """Decode on a background thread; then(result or None) runs when it is finished."""
        self.generation, self.length, self.result = generation, len(audio), None
        self.cancel()
        done = self.done = threading.Event()
        unwanted = self.unwanted = threading.Event()

        def work():
            result = None
            try:
                result = self.recognize(audio, *rest, outdated=unwanted.is_set)
                if self.done is done:
                    self.result = result
            except (Exception, GaveUp):
                pass  # the normal decode reports the problem
            finally:
                done.set()
                if then:
                    then(result)
        thread = threading.Thread(target=work, daemon=True)
        thread.start()
        return thread

    def cancel(self):
        """The person went on speaking, or a newer decode covers more: stop working on this one."""
        self.unwanted.set()

    def take(self, generation, audio):
        """The finished result for this capture, or None when the whole recording must be decoded."""
        if self.generation != generation or len(audio) < self.length or self.speech(audio[self.length:]):
            self.cancel()
            return None
        done = self.done
        done.wait(20)
        result = self.result if self.done is done else None
        self.generation = None
        return result if result is not None and result.text else None
