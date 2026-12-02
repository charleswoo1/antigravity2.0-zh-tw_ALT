# Handoff — Antigravity 2.37.0 / ALT 2.37.0

**Status:** COMPLETE
**Issue:** [#113](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/issues/113)
**Main baseline:** f0c2bae2bbd22127a042c858b5487582c5e164f3
**Compatibility baseline:** eca38b8f1b583500e09d09a1887f8b85f47c7d24 from [PR #112](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/pull/112)
**Target:** main
**Branch:** codex/antigravity-2.37.0-compatibility
**Prepared:** 2026-12-02

## Goal

Localize the Windows Antigravity 2.37.0 installation, register verified support, and align the ALT version.

## Non-goals

Formal publication, unrelated translation changes, live renderer inspection and macOS real-install validation.

## Constraints

Follow AGENTS.md and COMPATIBILITY.md. Keep older profiles and protected zones intact. Preserve the native loading overlay and its controls. Record fingerprints without shipping official files.

## Implementation steps

1. Refresh main and compare the candidate with the unmerged verified 2.35.1 baseline.
2. Review the new overlay and add version-specific audit anchors.
3. Verify controlled real apply and exact restore before registering the version.
4. Align metadata, exercise both overlay profiles, and verify repeat apply and the official backup.
5. Build and test Windows installers and submit a PR to main with the verified 2.35.1 baseline.

## Acceptance criteria

Candidate and final audits pass. The official archive can be restored exactly. Local Antigravity stays localized with a verified same-version backup, and the updated compatibility list is submitted for review.

## Tests

Run core and packaging checks, the overlay audit regression, controlled real apply/restore, installed archive integrity, and Windows x64 build and installer E2E.

## Git / PR rules

Submit a short branch to main. Keep existing PRs and release refs intact. Merge and publication require owner authorization.

## Execution Result

- The previous profile required review after the loading overlay gained optional window controls. The new profile verifies the controls container and its insertion point and retains the original overlay. The menu, tray and wizard preload fingerprints match 2.35.1.
- Controlled apply and exact restore passed. Official archive SHA-256 7781b2aa00300902a2a3e2e5f6722eedc32216c290f426b47b767c7ce8c08e5f. All 377 unpacked files retained fingerprint 5ba96a2eaf81be2dbc860c4f52a9f351a35fb06847f906e32ee6c4d5e776286f.
- Core and packaging checks, overlay regression checks, final and repeated apply, the verified final audit, and Windows x64 installer build and E2E passed. Both preloads, both menu injection points and the original overlay passed integrity checks. The official backup is retained. Localized archive SHA-256 b1a82c3237595a57a9c595af96153de25341687344d0a2729cfd5d199559e822.

## Owner-authorized publication

PR #114 passed CI and merged at e4595145ce2bc8fb3efb18fa80feb83fedbd16d1, including the verified 2.35.1 support from PR #112. The owner authorized ALT 2.37.0 publication on 2026-12-02. See the [release evidence](ALT-2.37.0-RELEASE.md).
