# Seasons Feedback Ownership

Seasons feedback and its triage ledger are maintained only in `bgx_seasons`:

- `bgx_seasons/docs/games/seasons-feedback.md`
- `bgx_seasons/docs/games/seasons-feedback-triage.md`

The previous host copies were removed after consolidating all 63 entries through
2026-12-02 17:50 Asia/Shanghai. Do not recreate them here. The database remains in
the host; file ownership does not move the database or affect feedback submission.

Set `SEASONS_REPO` to a checked-out Seasons repository (default: the submodule).
`export-seasons-feedback.mjs` validates the target repository and rejects host
output paths. `sync-feedback.sh` commits each game's raw feedback only in its own
repository, on `main`; it refuses dirty feedback files and development branches.
Review and commit triage manually. No automatic checkout, rebase or force-push.

Before enabling the revised cron, initialize the submodule on its tracking
`main` branch, configure push credentials for both repositories, and deploy the
three feedback scripts together. The host mirror script excludes both canonical
Seasons documents from copying, pruning and drift checks.

Historical relative links elsewhere in host documentation refer to these
canonical submodule paths, not to a second host ledger.
