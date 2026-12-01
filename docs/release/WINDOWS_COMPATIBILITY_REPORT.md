# Windows compatibility report

| Check | Level reached | Evidence |
|---|---|---|
| Builds (portable exe) | Real hardware | r5.1 built into `D:\Talby-dev\current` |
| Launches with isolated profile | Real hardware | r5.1 opened for Mike |
| Native smoke (windows, timers, folders, IPC) | Real hardware | 155/157 r5.1 |
| Focus and split real windows | Real hardware | verified r5.1 |
| Upgrade preserves data | Real hardware | 0.2.11→0.2.12: 131 messages, 3 chats, settings kept |
| Single instance, sleep/resume, lock | Implemented | main.cjs handlers; not exercised live |
| Multiple monitors, DPI 125–200 % | Not tested | – |
| Fresh Windows profile / clean VM | **Not tested** | – |
| Windows 10 | Not tested | – |
| Installer, uninstall | **Missing** | portable only |
| Code signing, SmartScreen | **Missing** | unsigned |
| Windows CI runner | Missing | no repo |

Hardware tested: one PC (DESKTOP-AIG7FGP) with an NVIDIA GPU (CUDA speech). CPU-only machines are covered by the CPU path in code but not measured.

An in-app diagnostics export (`action-diagnostics.cjs`) exists for machine-specific reports.
