import sys

from devices import DefaultInputWatcher, default_capture_id, refresh_portaudio


def scripted(*values):
    values = list(values)
    return lambda: values.pop(0) if len(values) > 1 else values[0]


def test_a_new_default_microphone_is_noticed_once_until_adopted():
    watch = DefaultInputWatcher(scripted("{mic-a}", "{mic-a}", "{headset}", "{headset}"))
    assert watch.enabled and not watch.poll()
    assert watch.poll() and watch.changed.is_set()
    watch.adopt()
    assert watch.current == "{headset}" and not watch.changed.is_set()
    assert not watch.poll()


def test_missing_or_unreadable_devices_never_count_as_a_change():
    watch = DefaultInputWatcher(scripted("{mic-a}", "", None, "{mic-a}"))
    assert not watch.poll() and not watch.poll() and not watch.poll()


def test_reader_errors_are_ignored():
    def broken():
        raise OSError("COM unavailable")
    watch = DefaultInputWatcher(broken)
    assert not watch.enabled and not watch.poll()


def test_a_first_reading_after_start_becomes_the_reference():
    watch = DefaultInputWatcher(scripted("", "{mic-a}", "{mic-b}"))
    assert not watch.poll() and watch.current == "{mic-a}"
    assert watch.poll()


def test_off_windows_the_default_device_is_unknown():
    if sys.platform != "win32":
        assert default_capture_id() is None


def test_portaudio_is_reinitialised_even_if_terminate_fails():
    calls = []
    class SD:
        def _terminate(self):
            calls.append("terminate")
            raise RuntimeError("not initialised")
        def _initialize(self):
            calls.append("initialize")
    try:
        refresh_portaudio(SD())
    except RuntimeError:
        pass
    assert calls == ["terminate", "initialize"]
