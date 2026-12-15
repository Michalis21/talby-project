# Interaction checks · 12 December

| Friction | Change | Evidence |
|---|---|---|
| Offline sign-in left no clear recovery | Retry reconnects the browser page. Popup cancellation allows another attempt. | Edge at 360 and 1280 px with simulated SDK failure and cancellation. Keyboard focus, Enter retry, reduced motion and overflow checked. Local Impeccable scan cleared after removing glow and radial decoration. |
| Missing browser asset could leave a pending login | Read both assets before launching the browser | Loopback tests. Live Google and packaged login pending. |
| Entering 01:00 produced a 13:00 event | Preserve zero-padded times and retain the bare “at 3” afternoon default | Athens UTC conversion, ICS round trip and Windows conflict warning passed. |

Next check the sign-in flow at 200% zoom with Narrator, including whether the status is announced once on retry. Keep the existing desktop identity.
