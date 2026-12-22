"""Local inference selection, validated by real encoder/decoder work.

CUDA discovery is not a readiness check: DLL loading can fail on the first
transcription even after constructing WhisperModel. Never download libraries,
change global PATH, or expose local paths in diagnostic metadata.
"""
def failure_category(error):
    message = str(error).casefold()
    if any(value in message for value in ("cublas", "cudnn", ".dll", "shared object", "not found")):
        return "gpu-runtime-unavailable"
    if any(value in message for value in ("out of memory", "allocation", "failed to allocate memory", "insufficient memory", "bad_alloc", "not enough memory", "virtualalloc", "paging file is too small")):
        return "gpu-memory-unavailable"
    return "gpu-initialization-failed"


class LocalWhisper:
    """One lazily loaded model; unavailable GPU safely falls back once to CPU."""

    def __init__(self, source, cache, requested="auto", factory=None, capabilities=None, warmup=None, cpu_threads=4):
        if requested not in ("auto", "cpu", "cuda"):
            raise ValueError("Unsupported inference device.")
        self.source, self.cache, self.requested = str(source), str(cache), requested
        self.cpu_threads = cpu_threads  # measured on this PC when it matters (tune.py)
        self.factory, self.capabilities = factory, capabilities
        self.warmup = warmup or self._warmup
        self.model = None
        self.metadata = {"device": None, "compute_type": None, "fallback_reason": None}

    @staticmethod
    def _warmup(model):
        import numpy as np
        # Explicit language and disabled VAD force genuine model inference even
        # with silent synthetic PCM. Consume the lazy generator before readiness.
        segments, _ = model.transcribe(np.zeros(6400, dtype=np.float32), language="en",
            beam_size=1, temperature=0, vad_filter=False, condition_on_previous_text=False,
            no_speech_threshold=None, compression_ratio_threshold=None, log_prob_threshold=None)
        list(segments)

    @staticmethod
    def _capabilities():
        import ctranslate2
        if ctranslate2.get_cuda_device_count() < 1:
            return set()
        return ctranslate2.get_supported_compute_types("cuda")

    @staticmethod
    def _release(model):
        # Do not retain failed GPU allocations while loading the CPU fallback.
        native = getattr(model, "model", None)
        unload = getattr(native, "unload_model", None)
        if callable(unload):
            try:
                unload()
            except Exception:
                pass

    def load(self):
        if self.model is not None:
            return self.model
        if self.factory is None:
            from faster_whisper import WhisperModel
            self.factory = WhisperModel
        fallback = None
        if self.requested != "cpu":
            candidate = None
            try:
                supported = (self.capabilities or self._capabilities)()
                precision = "int8_float16" if "int8_float16" in supported else "float16" if "float16" in supported else None
                if precision:
                    candidate = self.factory(self.source, device="cuda", compute_type=precision,
                        cpu_threads=self.cpu_threads, download_root=self.cache, local_files_only=True)
                    self.warmup(candidate)
                    self.model = candidate
                    self.metadata = {"device": "cuda", "compute_type": precision, "fallback_reason": None}
                    return self.model
                fallback = "gpu-unavailable"
            except Exception as error:
                fallback = failure_category(error)
            finally:
                if candidate is not None and candidate is not self.model:
                    self._release(candidate)
            if self.requested == "cuda":
                # Explicit research runs must fail rather than disguise a CPU
                # result as GPU performance. Product default is resilient auto.
                raise RuntimeError(fallback)
        candidate = self.factory(self.source, device="cpu", compute_type="int8",
            cpu_threads=self.cpu_threads, download_root=self.cache, local_files_only=True)
        self.warmup(candidate)
        self.model = candidate
        self.metadata = {"device": "cpu", "compute_type": "int8", "fallback_reason": fallback}
        return self.model
