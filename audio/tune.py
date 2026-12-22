"""How many processor threads hear fastest on this PC? (CAT-A396)

python tune.py MODEL_DIR --threads 4,6,8

The best number depends on the processor: more threads help on some, and on others the slow cores hold the fast ones
back. So it is measured, once, on the PC itself, while nobody is using it. The work is the same every time: listening
to about six seconds and writing a short sentence. Nothing is recorded: the sound is made here.
"""
from platform_support import prepare_platform
prepare_platform()
import argparse
import json
import time

ROUNDS = 5
FRAMES = 640     # 6.4 s, a usual short request with its margin (window.py)
TOKENS = 14      # about what a short request takes to write


def job(model):
    """One request's worth of work for this model, as a function."""
    import numpy as np
    sound = np.random.default_rng(3).normal(0, .01, 16000 * 7).astype(np.float32)
    features = model.feature_extractor(sound)[..., :FRAMES]
    ids = [model.hf_tokenizer.token_to_id(t) for t in ("<|startoftranscript|>", "<|notimestamps|>", "<|endoftext|>")]
    start, end = [i for i in ids[:2] if i is not None], ids[2]

    def once():
        heard = model.encode(features)
        # The end is ruled out, so every round writes the same number of words.
        model.model.generate(heard, [start], beam_size=5, max_length=len(start) + TOKENS,
                             suppress_tokens=[-1] if end is None else [-1, end])
    return once


def measure(load, threads, clock=time.perf_counter):
    """The fastest round: anything else running can only make a round slower."""
    once = job(load(threads))
    once()
    times = []
    for _ in range(ROUNDS):
        begun = clock()
        once()
        times.append(clock() - begun)
    return min(times)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("model")
    parser.add_argument("--threads", required=True)
    args = parser.parse_args()
    from faster_whisper import WhisperModel

    def load(threads):
        return WhisperModel(args.model, device="cpu", compute_type="int8", cpu_threads=threads, local_files_only=True)
    for threads in [int(part) for part in args.threads.split(",")]:
        print(json.dumps({"threads": threads, "seconds": round(measure(load, threads), 4)}), flush=True)


if __name__ == "__main__":
    main()
