"""Follow the Windows default microphone when it changes (a headset plugged in or out).

Only used when the person left the microphone on "Default". A chosen microphone is
never replaced. Reading the default device is read-only: no Windows setting changes.
"""
import ctypes
import sys
import threading
import time

_CLSID_ENUMERATOR = "{BCDE0395-E52F-467C-8E3D-C4579291692E}"
_IID_ENUMERATOR = "{A95664D2-9614-4F35-A746-DE8DB63617E6}"
_E_CAPTURE, _E_CONSOLE, _CLSCTX_ALL = 1, 0, 0x17


class _GUID(ctypes.Structure):
    _fields_ = [("Data1", ctypes.c_uint32), ("Data2", ctypes.c_uint16),
                ("Data3", ctypes.c_uint16), ("Data4", ctypes.c_ubyte * 8)]


def _method(obj, index, *argtypes):
    # COM vtable call: IUnknown 0-2, IMMDeviceEnumerator.GetDefaultAudioEndpoint 4, IMMDevice.GetId 5.
    table = ctypes.cast(obj, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p)))[0]
    return ctypes.WINFUNCTYPE(ctypes.c_long, ctypes.c_void_p, *argtypes)(table[index])


def default_capture_id():
    """The Windows default recording device's endpoint id, "" when there is none,
    or None when it can't be read (not Windows, or COM unavailable)."""
    if sys.platform != "win32":
        return None
    ole32 = ctypes.windll.ole32
    ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]
    initialized = ole32.CoInitializeEx(None, 0) in (0, 1)  # S_OK or S_FALSE
    enumerator, device, text = ctypes.c_void_p(), ctypes.c_void_p(), ctypes.c_void_p()
    try:
        clsid, iid = _GUID(), _GUID()
        if ole32.CLSIDFromString(_CLSID_ENUMERATOR, ctypes.byref(clsid)) or ole32.CLSIDFromString(_IID_ENUMERATOR, ctypes.byref(iid)):
            return None
        if ole32.CoCreateInstance(ctypes.byref(clsid), None, _CLSCTX_ALL, ctypes.byref(iid), ctypes.byref(enumerator)) or not enumerator:
            return None
        get_default = _method(enumerator, 4, ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p))
        if get_default(enumerator, _E_CAPTURE, _E_CONSOLE, ctypes.byref(device)) or not device:
            return ""  # No recording device right now.
        if _method(device, 5, ctypes.POINTER(ctypes.c_void_p))(device, ctypes.byref(text)) or not text:
            return None
        return ctypes.wstring_at(text.value)
    except Exception:
        return None
    finally:
        if text:
            ole32.CoTaskMemFree(text)
        for obj in (device, enumerator):
            if obj:
                _method(obj, 2)(obj)
        if initialized:
            ole32.CoUninitialize()


class DefaultInputWatcher:
    """Polls the default recording device and sets .changed when a different one appears.

    Unknown (None) or missing ("") readings never count as a change: with no microphone
    there is nothing to switch to, and the stalled-input recovery handles that case.
    """

    def __init__(self, reader=default_capture_id, interval=2.0):
        self.reader, self.interval = reader, interval
        self.changed = threading.Event()
        self.current = self._read()
        self._stop = threading.Event()

    @property
    def enabled(self):
        return bool(self.current)

    def _read(self):
        try:
            return self.reader()
        except Exception:
            return None

    def poll(self):
        value = self._read()
        if self.current and value and value != self.current:
            self.changed.set()
        elif not self.current and value:
            self.current = value  # First successful reading.
        return self.changed.is_set()

    def adopt(self):
        """Call after switching: the device in use now is the reference."""
        value = self._read()
        if value:
            self.current = value
        self.changed.clear()

    def start(self):
        if self.current is None and sys.platform != "win32":
            return self
        def loop():
            while not self._stop.wait(self.interval):
                self.poll()
        threading.Thread(target=loop, daemon=True).start()
        return self

    def stop(self):
        self._stop.set()


def refresh_portaudio(sd):
    """PortAudio lists devices once per initialisation. Re-initialise it (no stream may be
    open) so a newly plugged microphone and the new default are visible."""
    try:
        sd._terminate()
    finally:
        sd._initialize()
    time.sleep(0.05)
