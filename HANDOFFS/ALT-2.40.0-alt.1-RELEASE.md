# Handoff — ALT 2.40.0-alt.1 Release

**Status** — READY_FOR_REVIEW
**Issue** — Release authorization was given in the project conversation. The code change is tracked in [PR #119](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/pull/119).
**Baseline commit** — `c431b3ec2da132740cc6dc0e9ec5167a65f50cca`
**Authorization** — The repository owner requested merge and publication on 2026-12-14, conditional on all PR checks passing.

## Goal

Record the release of ALT 2.40.0-alt.1 and provide evidence that the published packages came from the verified main commit.

## Non-goals and constraints

This documentation PR records the existing release. Release changes, translation changes, and installer changes are outside its scope. Follow [AGENTS.md](../AGENTS.md) and [RELEASING.md](../RELEASING.md) for the controlled release workflow and the fixed public asset names.

## Steps and acceptance criteria

1. Confirm every CI job passed for the merged PR head and the resulting main commit.
2. Confirm the controlled release ran on that main commit, the annotated tag resolves to it, and GitHub published the revision as a formal release.
3. Download all five assets through the permanent links. Require HTTP 200 for each download, compare the computed SHA-256 digests with the GitHub asset metadata, and verify all four package entries in `SHA256SUMS.txt`.
4. Submit the verification record for review in a documentation-only PR to `main`.

## Tests

The PR and main CI each ran the Ubuntu core checks, Windows x64 installer end-to-end tests, and both macOS app builds. The controlled release ran its authorization checks and verified the Windows, macOS Intel and macOS Apple Silicon packages before publication. Post-publication verification required the GitHub release and asset metadata, the peeled Git tag, and SHA-256 checks of the downloaded bytes.

## Git and PR rules

The authorized release branch was `release/v2.40.0-alt.1`. Submit this record from `codex/alt-2.40.0-alt.1-release-evidence` to `main` for review.

## Execution Result

ALT 2.40.0-alt.1 was published on **2026-12-14 at 13:07:46 Asia/Taipei** as the latest formal release. The annotated tag `v2.40.0-alt.1` resolves to `c431b3ec2da132740cc6dc0e9ec5167a65f50cca`. [GitHub Release](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/releases/tag/v2.40.0-alt.1)

| Check | Commit | Result |
| --- | --- | --- |
| PR #119 | `7d721dd7d29d3ebe0c72900adaf7267eea5edc73` | 4 of 4 passed. [PR CI 49215871789](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/actions/runs/49215871789) |
| Main after merge | `c431b3ec2da132740cc6dc0e9ec5167a65f50cca` | 4 of 4 passed. [Main CI 49216394120](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/actions/runs/49216394120) |
| Controlled release | `c431b3ec2da132740cc6dc0e9ec5167a65f50cca` | Authorization, all three platform builds, and publication passed. [Release workflow 49216780232](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/actions/runs/49216780232) |

### Published asset verification

All five permanent download URLs returned HTTP 200. Locally computed SHA-256 digests of the downloaded files matched GitHub's asset digests. The four binary and archive digests also matched every entry in the downloaded checksum file. The links in the table point to the recorded version.

| Release asset | Downloaded SHA-256 |
| --- | --- |
| [Antigravity-ZH-Hant-TW-ALT-Windows.exe](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/releases/download/v2.40.0-alt.1/Antigravity-ZH-Hant-TW-ALT-Windows.exe) | `093a86e47d566741f6dff9279c8061a5f65ebe698c2128ab51d34ee369001390` |
| [Antigravity-ZH-Hant-TW-ALT-Windows-Restore.exe](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/releases/download/v2.40.0-alt.1/Antigravity-ZH-Hant-TW-ALT-Windows-Restore.exe) | `6fa132daadfb113d46cb6ccd48e702134df45c4cda8a808666bd6655dd632ace` |
| [Antigravity-ZH-Hant-TW-ALT-macOS-arm64.zip](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/releases/download/v2.40.0-alt.1/Antigravity-ZH-Hant-TW-ALT-macOS-arm64.zip) | `c48c9883e20a13e7199e846fd3407521c3d6425b9b8193ee8afa8c8c9043fd56` |
| [Antigravity-ZH-Hant-TW-ALT-macOS-x64.zip](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/releases/download/v2.40.0-alt.1/Antigravity-ZH-Hant-TW-ALT-macOS-x64.zip) | `5f7ca27e88298718f09f3644983824e423111e552ee8bc60f9256c36e9f9e8c3` |
| [SHA256SUMS.txt](https://github.com/charleswoo1/antigravity2.0-zh-tw_ALT/releases/download/v2.40.0-alt.1/SHA256SUMS.txt) | `04292d86edd7d218a51e39c215719c9868f1a194c353617f80c3b738318b868a` |
