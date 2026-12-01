import threading

import pytest

from startup import warm_up


class FakeEnhanced:
    def __init__(self, configured=True, works=True, log=None):
        self.paths = ("model", "manifest", "runtime", "runtime-manifest") if configured else (None, None, None, None)
        self.works, self.log = works, log
        self.engine, self.reason = None, "not-installed"

    def prepare(self):
        self.log.append(("prepare", self.lock_held()))
        if self.works:
            self.engine, self.reason = "gpu", None
        else:
            self.reason = "gpu-unavailable"
        return self.engine


def run(configured=True, works=True, on_disk=True, standard_fails=False):
    log, lock = [], threading.Lock()
    enhanced = FakeEnhanced(configured, works, log)
    enhanced.lock_held = lock.locked
    state = {"standard": None}

    def load():
        log.append(("load-standard", lock.locked()))
        if standard_fails:
            raise RuntimeError("no standard model")
        state["standard"] = "cpu"

    def release():
        log.append(("release-standard", lock.locked()))
        state["standard"] = None

    def announce():
        log.append(("ready", enhanced.engine or state["standard"], enhanced.reason))

    warm_up(enhanced, load, release, lock, announce, on_disk)
    return log, state


def test_standard_answers_first_then_enhanced_replaces_it():
    log, state = run()
    assert log == [
        ("load-standard", True),
        ("ready", "cpu", "enhanced-loading"),
        ("prepare", False),  # enhanced loads without blocking recognition
        ("release-standard", True),
        ("ready", "gpu", None),
    ]
    assert state["standard"] is None


def test_enhanced_failure_keeps_standard_and_reports_why():
    log, state = run(works=False)
    assert log[-1] == ("ready", "cpu", "gpu-unavailable")
    assert state["standard"] == "cpu"
    assert not any(step[0] == "release-standard" for step in log)


def test_without_a_standard_model_on_disk_the_original_order_is_kept():
    log, _ = run(on_disk=False)
    assert log == [("prepare", True), ("ready", "gpu", None)]


def test_without_a_standard_model_on_disk_and_no_gpu_standard_loads_after():
    log, _ = run(on_disk=False, works=False)
    assert log == [("prepare", True), ("load-standard", True), ("ready", "cpu", "gpu-unavailable")]


def test_standard_only_setup_is_unchanged():
    log, _ = run(configured=False, works=False)
    assert log == [("prepare", True), ("load-standard", True), ("ready", "cpu", "gpu-unavailable")]


def test_a_broken_standard_model_falls_back_to_the_original_order():
    log, _ = run(standard_fails=True)
    assert log == [("load-standard", True), ("prepare", True), ("ready", "gpu", None)]


def test_fallback_errors_still_reach_the_caller():
    with pytest.raises(RuntimeError):
        run(on_disk=False, works=False, standard_fails=True)
