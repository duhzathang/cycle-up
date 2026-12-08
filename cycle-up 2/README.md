# Cycle Up

Open `dist/index.html` for the local demo. To present, start a simulated wash, select **5 minutes left**, **Finish cycle**, and **Trigger reminder**. Select **Start simulated drying** and repeat the milestones. End with **Mark collected**. The manual timer accepts a wash or dry duration from 1 to 600 minutes. Start physical machines at their own controls.

Preferences, alerts, and history are saved in browser storage. Both modes use timestamp-based countdowns. Alerts are processed for the selected mode while the app is running and reconcile on return. Closed-page push delivery is outside this prototype. Browser notifications depend on permission and platform support. Metrics are scoped to the selected mode. The JSON event export covers both modes and includes cycle starts, completions, collections, cancellations, and alerts generated. Alert generation does not measure delivery or views.

## Authorized machine integration

The static demo ships without a live machine client. The server-side adapter contract in `server/machine-adapter.mjs` is ready for a vendor-specific implementation after identifying the exact model and verifying its authorized API capabilities.

- Resolve the account from an authenticated server session and verify device ownership or delegated control on every read and command. Keep vendor credentials and refresh tokens server-side.
- Implement `readAuthorizedDevice` using official telemetry. Map it to model, device kind, phase, remaining time, freshness, and explicit capabilities. Unknown or stale values disable the dry action. Report live tracking only after an authorized device read has been verified.
- For a combo, verify the wash finished and the same load remains inside. For a stand-alone dryer, require verified local loading and local remote enable. In both cases, require affirmative safety interlocks, including door status as defined by the vendor.
- Implement `startDryIfEligible` with server-side idempotency and the vendor's guarded start operation. The operation must enforce current readiness at acceptance. If the API cannot guarantee the preconditions, leave remote drying disabled. Report command acceptance separately from confirmed cycle start, and reconcile ambiguous responses against vendor telemetry before retrying.
- Drive cycle updates from authenticated vendor events or authorized polling. A production notification service can schedule reminders from those updates. Do not infer load readiness from elapsed time or use general power switching as a substitute for appliance controls.
