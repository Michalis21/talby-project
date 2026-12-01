"""Speech start-up order: standard speech answers while enhanced speech loads."""


def warm_up(enhanced, load_standard, release_standard, lock, announce, standard_on_disk):
    """Load the recognizers and call announce() each time the ready engine changes.

    Enhanced (GPU) speech can take close to a minute to verify and load. When the
    standard model is already on disk it loads first and answers; the enhanced
    engine then loads without holding the recognizer lock, and replaces it when
    ready. Without a standard model on disk the original order is kept: enhanced
    first, standard only as its fallback. Exceptions from the fallback order
    propagate to the caller, as before.
    """
    standard_first = bool(any(enhanced.paths) and standard_on_disk)
    if standard_first:
        try:
            with lock:
                load_standard()
        except Exception:
            standard_first = False
        else:
            enhanced.reason = "enhanced-loading"
            announce()
    if not standard_first:
        with lock:
            # A verified GPU engine handles both wake confirmation and final ASR.
            # Keep the CPU fallback lazy instead of retaining two large recognizers
            # beside the local language model.
            if enhanced.prepare() is None:
                load_standard()
    elif enhanced.prepare() is not None:
        with lock:
            # The enhanced engine now answers everything; free the CPU copy.
            release_standard()
    announce()
