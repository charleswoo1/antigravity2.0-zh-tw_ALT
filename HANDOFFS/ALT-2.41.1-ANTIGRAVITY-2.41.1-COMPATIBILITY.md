# Antigravity 2.41.1 / ALT 2.41.1

**Status** — READY_FOR_REVIEW

**Issue** — [#121](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/issues/121)

**Baseline commit** — 9772611543bcc1c2d9bec6bd9e397dbb958468de

## Goal

Localize the Windows 2.41.1 installation and register the verified upstream version.

## Non-goals and constraints

Follow AGENTS.md and COMPATIBILITY.md. Preserve protected developer content. Track source and fingerprints only. Publication requires explicit authorization.

## Steps and acceptance criteria

1. Run the read-only audit with the existing shared-controls profile and check changed member fingerprints.
2. Run core checks and a controlled apply and restore with the app stopped. Require exact archive restoration and unchanged unpacked fingerprints.
3. Add 2.41.1 to the allowlist after verification and align the ALT version.
4. Apply twice and verify the installed archive, official backup and live Windows UI.

## Tests

Run core and packaging suites, the candidate and final audits, the real-install verification tool, installed JavaScript syntax and source checks, and a Windows UI smoke check.

## Git and PR rules

Submit the compatibility branch to main for review. Keep merging and release authorization separate.

## Execution Result

Windows 2026-12-17. The existing shared-controls profile passed. Tray and shared window-controls fingerprints changed, while both preloads, the application menu and the loading overlay matched 2.40.0. The controlled cycle restored official SHA-256 `e9b27e4583b0809d7a9b209b09553bb65b31beb0e8b9ebc1857ca0a85fe1f123`. The 377 unpacked files retained their fingerprint.

Core and packaging tests, both final applies and the final read-only audit passed. Six JavaScript members parsed. Both original preload sources, both menu injection points, and the original overlay and controls module passed verification. The official backup matches the restored archive. The installed archive SHA-256 is `7f7499e232b483969558bd14c59d4efadd07a32a35359733e29530c93d8d9c29`.

After relaunch, the sidebar and settings labels appeared in Traditional Chinese. The voice slider accessible name was localized and the protected settings search placeholder retained its original text. The original background setting was restored. The live check covered the Windows UI controls listed here.
