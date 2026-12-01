"""Use CPython's native Windows metadata fallback in the speech process.

CPython 3.12 platform queries WMI synchronously, including for platform.system().
Audio/ML dependency imports can consequently hang when the WMI service stalls.
The pinned runtime already provides a native Windows-version/environment
fallback for an unavailable WMI provider. Select that fallback for this process
only; never stop services, alter the registry, or change the installed stdlib.
"""
import sys


def prepare_platform(module=None, target=None):
    if (target or sys.platform) != "win32":
        return
    if module is None:
        import platform as module
    if not hasattr(module, "_wmi_query"):
        return

    def unavailable(*args, **kwargs):
        raise OSError("WMI metadata is not used by the speech process")

    # Private compatibility point of the pinned CPython 3.12 runtime. Returning
    # invented OS/CPU data would be wrong; OSError selects its native fallback.
    module._wmi_query = unavailable
