# Seasons Feedback Ownership

Seasons feedback and its triage ledger are maintained only in `bgx_seasons`:

- `bgx_seasons/docs/games/seasons-feedback.md`
- `bgx_seasons/docs/games/seasons-feedback-triage.md`

The previous host copies were removed after consolidating all 63 entries through
2026-12-02 17:50 Asia/Shanghai. Do not recreate them here. The database remains in
the host; file ownership does not move the database or affect feedback submission.

Set `SEASONS_REPO` to the canonical Seasons checkout (default:
`/home/squid/DSH_workspace/bgx_seasons`, the sibling of the host workspace).
`export-seasons-feedback.mjs` validates the target repository and rejects host
output paths. `sync-feedback.sh` commits each game's raw feedback only in its own
repository, on `main`; it refuses dirty feedback files and development branches.
Review and commit triage manually. No automatic checkout, rebase or force-push.

Before enabling the revised cron, check out the canonical Seasons repository on
its tracking `main` branch, configure push credentials for both repositories, and
deploy the three feedback scripts together. There is no host mirror script and no
submodule to initialize.

Other host documents may contain historical relative paths; the canonical
location is always `/home/squid/DSH_workspace/bgx_seasons`, not a second host
ledger.
