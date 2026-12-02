# Handoff — ALT 2.37.0 Release

**Status:** COMPLETE
**Issue:** [#115](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/issues/115)
**Baseline commit:** e4595145ce2bc8fb3efb18fa80feb83fedbd16d1
**Authorization:** The owner requested publication on 2026-12-02.

## Goal

Publish ALT 2.37.0 through the controlled Release bridge. Verify the formal Release and its public assets.

## Non-goals

Translation changes, replacement of earlier Releases, and local installation changes are outside this release.

## Constraints

Follow AGENTS.md and RELEASING.md. Confirm successful CI on main at the exact commit used for the release branch. Use package.json as the version authority and the controlled workflow to publish.

## Implementation steps

1. Resolve dependency audit failures and verify PR #114 before merge.
2. Wait for successful main CI and create release/v2.37.0 from that exact commit.
3. Verify the controlled workflow completes and publishes the Release.
4. Confirm the annotated tag, latest status, all fixed-name assets, SHA-256 checksums and permanent download links.
5. Submit the release record for review.

## Acceptance criteria

PR, main and release workflow checks pass. The tag resolves to the validated main commit. ALT 2.37.0 is the latest formal Release, the five permanent downloads work and the four package digests match SHA256SUMS.txt.

## Tests

Run the production dependency audit, core and packaging tests, Windows installer tests and macOS builds. Post-publication checks use GitHub's API, SHA-256 and HTTP requests.

## Git / PR rules

Use the owner-authorized release branch and controlled workflow to create the tag and Release. Submit the evidence on a separate PR to main.

## Execution Result

- PR #114's first CI attempt failed the production dependency audit. Updated the bundled glob and minimatch pins to 14.0.7 and 11.0.10 and regenerated the lockfile and license notices. The local audit returned zero vulnerabilities, and the core and packaging checks passed.
- PR #114 passed all four CI jobs in run 46796636890 at 3a4f2c7ffcbf729fb28bf0ab797fbcc6e2cb8b45 and merged at the baseline.

- Main CI 46797106417 passed at the baseline. Controlled Release 46797548238 verified the owner and baseline, reran the dependency audit, built the three platform variants and published ALT 2.37.0.
- The annotated tag resolves to the validated commit. ALT 2.37.0 is the latest formal release. All four SHA-256 entries matched GitHub's package digests, the checksum file digest matched, and all five permanent downloads returned HTTP 200.
- Antigravity-ZH-Hant-TW-ALT-macOS-arm64.zip sha256:0468ce596028e25c72a0a7a064bdc3f4855a0775f310fb8f0a8bdde1e12eb07f
- Antigravity-ZH-Hant-TW-ALT-macOS-x64.zip sha256:e88f2b80a62fd734c6fbb0218954c50875dc10b17b6cd68866bd389ec53aff6d
- Antigravity-ZH-Hant-TW-ALT-Windows-Restore.exe sha256:887bcdac5450cffa5606c914fbbac6288692285b90f0e0ae2356ec9d7cb85f68
- Antigravity-ZH-Hant-TW-ALT-Windows.exe sha256:b157a64426913aa19b58cf8a772922f1b991493c5380ea60473fc4891115cb49
- SHA256SUMS.txt sha256:d3a3a3d86ccee38e0c93be46a524e77a608cb05d120b5dee267673f0c48b0efa
