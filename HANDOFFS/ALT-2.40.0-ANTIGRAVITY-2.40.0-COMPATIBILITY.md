# Antigravity 2.40.0 / ALT 2.40.0

Status — READY_FOR_REVIEW
Issue — #117
Baseline — e4595145ce2bc8fb3efb18fa80feb83fedbd16d1

## Goal

Localize the Windows 2.40.0 installation and verify the new tray and window controls layout.

## Non-goals and constraints

Keep prior profiles and protected developer content intact. Include only source and metadata. Release requires separate authorization.

## Steps and acceptance criteria

1. Audit the stopped application and check both uses of the shared count formatter and the window controls module.
2. Run regression tests, apply and restore. Require an exact SHA-256 match before registering support.
3. Align ALT metadata, apply twice and check signatures, menu blocks and the official backup.

## Tests

Run npm run check, npm run check:packaging, the read-only audit, controlled real-install verification and installed JavaScript checks.

## Git and PR

Submit codex/antigravity-2.40.0-compatibility to main for review. Leave merge and publication to the owner.

## Execution Result

Windows 2026-12-14. The initial audit identified three changed anchors. The new profile passed before mutation. Controlled restore and the retained official backup matched SHA-256 2b9919d7afadf9209fecbdff9ec967cd601a68fc562a14521ad866a99270e396. All 377 unpacked files matched during the controlled cycle.

Core and packaging checks, repeated installation and final audit passed. Six scripts parsed, both preload sources were preserved, two menu blocks were present and both window control files matched the originals. The localized formatter passed for 0, 1 and 3 agents. Localized SHA-256 d6728b0f66f2162572548be0267e025fea4ce6cfaca6e8ddf5beda16d26edef7. Live UI and macOS hardware were outside this Windows verification.
