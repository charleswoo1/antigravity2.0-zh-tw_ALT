# Antigravity 2.41.3 / ALT 2.41.3

**Status** — READY_FOR_REVIEW

**Issue** — [#123](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/issues/123)

**Main baseline** — `9772611543bcc1c2d9bec6bd9e397dbb958468de`

**Compatibility baseline** — `a46cc92e7dddfadcf5897bfd083dbe8d39ba3988` from [PR #122](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/pull/122).

## Goal

Localize the Windows 2.41.3 installation and register the verified upstream version.

## Non-goals and constraints

Follow AGENTS.md and COMPATIBILITY.md. Preserve protected developer content. Track only source and metadata. Publication requires owner authorization.

## Steps and acceptance criteria

1. Audit the stopped installation using the shared-controls profile and compare member fingerprints with 2.41.1.
2. Run core checks and a controlled apply and restore. Require the original archive SHA-256 and unpacked fingerprints to match after restore.
3. Register the verified version, align the ALT metadata, and run the core and packaging checks.
4. Apply twice, verify the installed archive and backup, and check the live Windows interface and the original background setting.

## Tests

Core and packaging suites, candidate and final audits, controlled real apply and restore, repeated application, installed JavaScript syntax and source preservation, and live Windows UI checks.

## Git and PR rules

Submit the compatibility branch to main for review. The branch includes the verified 2.41.1 compatibility commit from PR #122.

## Execution Result

The shared-controls profile passed. The tray, menu, both preloads, loading overlay, and shared window-controls module matched the 2.41.1 fingerprints. The controlled cycle restored official archive SHA-256 `0f68c477cc8f4e2bdfb4b34c1466d6ff00e100c19fcf381496cf756de1233048`. All 377 unpacked files retained their fingerprint.

During the first final apply, Windows reported a locked temporary file. ALT automatically rolled back and verified the original archive. The retry and repeated apply succeeded. Core and packaging suites, final audit, six installed JavaScript syntax checks, and official backup comparison passed. Localized archive SHA-256 `849de586ef651573a81524adf363aa8729e4bffd1b1815fc188b37ac265b0dc6`.

Relaunch verified the Traditional Chinese sidebar, relative timestamps, settings, and voice volume accessible name. The protected settings search hint retained its original text. The background setting was restored and the process remained active after closing the window. Antigravity was then reopened.
