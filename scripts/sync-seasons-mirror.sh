#!/usr/bin/env bash
# scripts/sync-seasons-mirror.sh —— 把四季插件从 BGX 主仓同步到 bgx_seasons 快照仓库
#
# 背景：bgx_seasons 是按 BGX 原路径镜像的「四季插件快照」仓库（同时是主仓的 submodule）。
# 它不能单独构建，只能整目录拷回 BGX 使用。手工 cp 会漂移（2026-12-02 发现 Panel.tsx
# 落后主仓、FeedbackDialog.tsx 已移到框架层但快照里还留着），所以用这个脚本统一同步。
#
# 用法（在 BGX 检出里执行）：
#   bash scripts/sync-seasons-mirror.sh            # 只检查，有漂移退出码 1
#   bash scripts/sync-seasons-mirror.sh --write    # 单向同步 主仓 → 快照，并重建 MANIFEST.md
#   bash scripts/sync-seasons-mirror.sh --write --prune   # 同上，并删除快照里多余的旧文件
#   MIRROR=/path/to/bgx_seasons bash scripts/sync-seasons-mirror.sh --check   # 指定快照路径
#
# 安全规则：
# - 只同步本文件列出的路径；不认识的路径不会被删除、也不会被覆盖
# - 删除只发生在被管理的目录内（rsync --delete）与显式列出的旧路径（DUPES）
# - Seasons feedback/triage are an exception: owned only by bgx_seasons, never mirrored.
# - Review local Seasons development before --write; this is not a two-way merge.
set -euo pipefail

MODE="check"
PRUNE=0
MIRROR=""

usage() { sed -n '2,30p' "$0"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --write) MODE="write" ;;
    --check) MODE="check" ;;
    --prune) PRUNE=1 ;;
    --mirror) shift; MIRROR="${1:-}"; [ -n "$MIRROR" ] || { echo "--mirror 需要路径" >&2; exit 2; } ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数：$1（--check / --write / --prune / --mirror <path>）" >&2; exit 2 ;;
  esac
  shift
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIRROR="${MIRROR:-$ROOT/bgx_seasons}"
[ -e "$MIRROR/.git" ] || { echo "不是 git 仓库：$MIRROR" >&2; exit 2; }
[ -d "$MIRROR/apps" ] || { echo "不像 bgx_seasons 快照仓库：$MIRROR" >&2; exit 2; }

# —— 被管理的路径（相对仓库根） ——
DIRS=(
  apps/server/src/games/seasons
  apps/web/src/games/seasons
  apps/web/src/assets/seasons
  docs/audit
  docs/reference
)
GLOBS=(
  apps/server/src/seasons-protocol.test.ts
  apps/server/scripts/oracle-seasons.mjs
  apps/server/scripts/oracle-seasons-l1.mjs
  apps/server/scripts/seasons-size.mjs
  apps/server/scripts/seasons-soak.mjs
  apps/server/scripts/seasons-ui-flow.mjs
  apps/server/scripts/seasons-view-perf.mjs
  apps/web/scripts/build-seasons-assets.py
  apps/web/scripts/seasons-render-smoke.mjs
  apps/web/scripts/seasons-ui-check.mjs
  packages/protocol/src/games/seasons.ts
  packages/protocol/src/games/seasons-cards.ts
  packages/protocol/src/games/seasons-cards-ext.ts
  packages/protocol/src/games/seasons-cards-all.ts
  packages/protocol/src/games/seasons-cards-promo.ts
  packages/protocol/src/games/seasons-workbook.ts
  scripts/export-seasons-feedback.mjs
  scripts/feedback-paths.mjs
  scripts/feedback-ownership.test.mjs
  scripts/feedback-mirror.test.mjs
  scripts/sync-seasons-mirror.sh
  scripts/audit-card-workbook.cjs
  scripts/sync-card-workbook.cjs
  scripts/import-card-images.cjs
  scripts/build-rule-markers.cjs
  scripts/build-score-markers.cjs
  scripts/probe-card-rules.mjs
  scripts/start-local.cjs
  scripts/sync-feedback.sh
  scripts/verify-seasons-assets.mjs
  scripts/qa-seasons-browser.mjs
  scripts/start-seasons-local.mjs
  scripts/extract-seasons-markers.mjs
  scripts/rebuild-seasons-full-faces.mjs
  scripts/deploy-local.sh
  scripts/deploy.sh
  scripts/make-architecture-diagram.py
  scripts/make-plane-bomb-onepager.py
  docs/games/seasons-*.md
  docs/games/developing-games.md
  docs/games/SEASONS-FEEDBACK-OWNERSHIP.md
  docs/card-effects.md
  docs/seasons_bga_rules_spec.md
  docs/seasons-assets.json
  docs/seasons-rework-2026-11-27.md
  TO_GPT.md
)
# 快照里的旧路径（早期仓库把文档放在根或 docs/ 下）；--write 时删除，避免三份同名文档漂移。
DUPES=(
  seasons-migration.md
  seasons-frontend-plan.md
  docs/seasons-migration.md
  docs/seasons-frontend-plan.md
  docs/seasons-integration-plan.md
  docs/developing-games.md
)

SRC_LIST="$(mktemp)"
trap 'rm -f "$SRC_LIST"' EXIT

list_source() {
  local d g f
  : > "$SRC_LIST"
  for d in "${DIRS[@]}"; do
    [ -d "$ROOT/$d" ] || { echo "缺少源目录：$d" >&2; exit 1; }
    find "$ROOT/$d" -type f | sed "s|^$ROOT/||" >> "$SRC_LIST"
  done
  for g in "${GLOBS[@]}"; do
    # shellcheck disable=SC2086  # 这里就是要让通配符展开
    for f in $ROOT/$g; do
      case "${f#"$ROOT"/}" in
        docs/games/seasons-feedback.md|docs/games/seasons-feedback-triage.md) continue ;;
      esac
      [ -f "$f" ] && printf '%s\n' "${f#"$ROOT"/}" >> "$SRC_LIST"
    done
  done
  sort -u -o "$SRC_LIST" "$SRC_LIST"
}

is_managed() {
  local rel="$1" d
  case "$rel" in
    docs/games/seasons-feedback.md|docs/games/seasons-feedback-triage.md) return 1 ;;
  esac
  for d in "${DIRS[@]}"; do
    case "$rel" in
      "$d"/*) return 0 ;;
    esac
  done
  case "$rel" in
    apps/server/src/seasons-protocol.test.ts) return 0 ;;
    apps/server/scripts/oracle-seasons.mjs|apps/server/scripts/oracle-seasons-l1.mjs) return 0 ;;
    apps/server/scripts/seasons-*.mjs) return 0 ;;
    apps/web/scripts/build-seasons-assets.py|apps/web/scripts/seasons-render-smoke.mjs) return 0 ;;
    packages/protocol/src/games/seasons.ts|packages/protocol/src/games/seasons-cards.ts) return 0 ;;
    packages/protocol/src/games/seasons-cards-ext.ts|packages/protocol/src/games/seasons-cards-all.ts) return 0 ;;
    scripts/export-seasons-feedback.mjs|scripts/feedback-paths.mjs|scripts/sync-feedback.sh|scripts/verify-seasons-assets.mjs) return 0 ;;
    scripts/feedback-ownership.test.mjs|scripts/feedback-mirror.test.mjs|scripts/sync-seasons-mirror.sh) return 0 ;;
    scripts/audit-card-workbook.cjs|scripts/sync-card-workbook.cjs|scripts/import-card-images.cjs) return 0 ;;
    scripts/build-rule-markers.cjs|scripts/build-score-markers.cjs|scripts/probe-card-rules.mjs|scripts/start-local.cjs) return 0 ;;
    scripts/qa-seasons-browser.mjs|scripts/start-seasons-local.mjs|scripts/extract-seasons-markers.mjs) return 0 ;;
    scripts/rebuild-seasons-full-faces.mjs|scripts/deploy-local.sh|scripts/deploy.sh) return 0 ;;
    scripts/make-architecture-diagram.py|scripts/make-plane-bomb-onepager.py) return 0 ;;
    docs/games/seasons-*.md|docs/games/developing-games.md) return 0 ;;
    docs/card-effects.md|docs/seasons_bga_rules_spec.md|docs/seasons-assets.json|docs/seasons-rework-2026-11-27.md) return 0 ;;
    TO_GPT.md) return 0 ;;
  esac
  return 1
}

# —— 检查 ——
report() {
  local missing=0 drift=0 extra=0 dupes=0 inbound=0 rel
  list_source
  while IFS= read -r rel; do
    if [ ! -f "$MIRROR/$rel" ]; then
      missing=$((missing + 1)); printf '  缺少  %s\n' "$rel"
    elif ! cmp -s "$ROOT/$rel" "$MIRROR/$rel"; then
      drift=$((drift + 1)); printf '  漂移  %s\n' "$rel"
    fi
  done < "$SRC_LIST"
  while IFS= read -r rel; do
    if is_managed "$rel" && ! grep -qxF "$rel" "$SRC_LIST"; then
      extra=$((extra + 1)); printf '  多余  %s\n' "$rel"
    fi
  done < <(cd "$MIRROR" && find . -path ./.git -prune -o -type f -print | sed 's|^\./||' | sort)
  for rel in "${DUPES[@]}"; do
    if [ -f "$MIRROR/$rel" ] && grep -qxF "$(canonical_of "$rel")" "$SRC_LIST"; then
      dupes=$((dupes + 1)); printf '  旧副本 %s\n' "$rel"
    fi
  done
  # TO_DS.md 由 GPT 在 Seasons 仓库维护，方向是 MIRROR → ROOT；不同文就是“待回传”
  if [ -f "$MIRROR/TO_DS.md" ] && ! cmp -s "$MIRROR/TO_DS.md" "$ROOT/TO_DS.md"; then
    inbound=1; printf '  待回传 %s（以 Seasons 仓为准）\n' "TO_DS.md"
  fi
  # 血缘检查：Angel-develop 上若有提交不在 main 的祖先里，GitHub 会显示“未合并”，
  # 但内容可能早已逐文件同步；提醒用 `git merge -s ours` 记录一次血缘即可，不要整仓覆盖。
  local ahead=0
  if git -C "$MIRROR" rev-parse --verify --quiet origin/Angel-develop >/dev/null 2>&1; then
    ahead=$(git -C "$MIRROR" rev-list --count "main..origin/Angel-develop" 2>/dev/null || echo 0)
  fi
  if [ "${ahead:-0}" -gt 0 ]; then
    printf '  血缘  Angel-develop 有 %s 个提交不在 main 历史里（内容可能已同步）→ 建议：git -C %s merge --allow-unrelated-histories -s ours origin/Angel-develop -m "merge: 记录血缘"
' "$ahead" "$MIRROR"
  fi
  CHECK_SUMMARY="缺少 $missing · 漂移 $drift · 多余 $extra · 旧副本 $dupes · 待回传 $inbound · 未记血缘 $ahead"
}

canonical_of() {
  case "$1" in
    seasons-migration.md|docs/seasons-migration.md) echo "docs/games/seasons-migration.md" ;;
    seasons-frontend-plan.md|docs/seasons-frontend-plan.md) echo "docs/games/seasons-frontend-plan.md" ;;
    docs/seasons-integration-plan.md) echo "docs/games/seasons-integration-plan.md" ;;
    docs/developing-games.md) echo "docs/games/developing-games.md" ;;
    *) echo "" ;;
  esac
}

# —— 写入 ——
write_sync() {
  local d rel
  for d in "${DIRS[@]}"; do
    mkdir -p "$MIRROR/$d"
    rsync -a --delete "$ROOT/$d/" "$MIRROR/$d/"
  done
  list_source
  while IFS= read -r rel; do
    mkdir -p "$MIRROR/$(dirname "$rel")"
    cp -a "$ROOT/$rel" "$MIRROR/$rel"
  done < "$SRC_LIST"
  if [ "$PRUNE" -eq 1 ]; then
    for rel in "${DUPES[@]}"; do
      [ -f "$MIRROR/$rel" ] || continue
      local canon; canon="$(canonical_of "$rel")"
      if [ -n "$canon" ] && grep -qxF "$canon" "$SRC_LIST"; then
        rm -f "$MIRROR/$rel"; printf '  删除旧副本 %s\n' "$rel"
      fi
    done
  fi
  if [ -f "$MIRROR/TO_DS.md" ] && ! cmp -s "$MIRROR/TO_DS.md" "$ROOT/TO_DS.md"; then
    cp -a "$MIRROR/TO_DS.md" "$ROOT/TO_DS.md"
    printf '  回传  TO_DS.md（Seasons 仓 → BGX 主仓）\n'
  fi
  regen_manifest
}

regen_manifest() {
  local tmp rel d count bytes
  tmp="$(mktemp)"
  {
    echo "# 文件清单（MANIFEST）"
    echo
    echo "> 由 \`scripts/sync-seasons-mirror.sh --write\` 自动生成，**不要手改**。"
    echo "> 本仓库按 BGX 仓库原路径镜像；在 BGX 检出里执行该脚本来同步。"
    echo
    echo "## 源码与文档"
    echo
    echo "| 路径 | 字节 |"
    echo "| --- | ---: |"
    while IFS= read -r rel; do
      case "$rel" in
        apps/web/src/assets/seasons/*|MANIFEST.md|README.md|.gitignore) continue ;;
      esac
      printf '| `%s` | %s |\n' "$rel" "$(stat -c %s "$MIRROR/$rel")"
    done < <( (cd "$MIRROR" && find . -path ./.git -prune -o -type f -print) | sed 's|^\./||' | sort )
    echo
    echo "## 素材（webp）"
    echo
    echo "| 目录 | 文件数 | 字节 | 说明 |"
    echo "| --- | ---: | ---: | --- |"
    for d in cards dice elements; do
      [ -d "$MIRROR/apps/web/src/assets/seasons/$d" ] || continue
      count="$(find "$MIRROR/apps/web/src/assets/seasons/$d" -type f | wc -l | tr -d ' ')"
      bytes="$(find "$MIRROR/apps/web/src/assets/seasons/$d" -type f -printf '%s\n' | awk '{s+=$1} END {print s+0}')"
      case "$d" in
        cards) echo "| \`apps/web/src/assets/seasons/cards\` | $count | $bytes | 卡图 1–50 + 卡背 |" ;;
        dice) echo "| \`apps/web/src/assets/seasons/dice\` | $count | $bytes | 4 季 × 5 颗 × 6 面 |" ;;
        elements) echo "| \`apps/web/src/assets/seasons/elements\` | $count | $bytes | 水/风/火/土 元素图标 |" ;;
      esac
    done
    echo
    echo "## 为什么会有这个仓库"
    echo
    echo "《四季物语》的规则引擎、协议、前端插件、素材与文档需要一个**开发者读得懂的快照**（包含开发期脚本），"
    echo "同时 BGX 主仓保持一份可直接构建运行的版本。两者路径一致，快照可以整目录拷回主仓。"
    echo "同步方向只有一个：**BGX 主仓 → 本仓库**。不要在本仓库里直接改文件，否则下次同步会覆盖。"
    echo "例外：Seasons 反馈与台账仅在本仓库维护，不从 BGX 覆盖或删除。"
    echo
    echo "总文件数（不含 \`.git\`）：$( (cd "$MIRROR" && find . -path ./.git -prune -o -type f -print) | wc -l | tr -d ' ' )"
  } > "$tmp"
  mv "$tmp" "$MIRROR/MANIFEST.md"
}

echo "仓库：$ROOT"
echo "快照：$MIRROR"
echo

if [ "$MODE" = "check" ]; then
  report
  echo "检查结果：$CHECK_SUMMARY"
  if ! printf '%s' "$CHECK_SUMMARY" | grep -qx '缺少 0 · 漂移 0 · 多余 0 · 旧副本 0 · 待回传 0 · 未记血缘 0'; then
    echo "→ 有差异；确认后运行：bash scripts/sync-seasons-mirror.sh --write --prune"
    exit 1
  fi
  echo "→ 快照与主仓一致"
  exit 0
fi

echo "同步中…"
write_sync
echo
report
echo "写入完成：$CHECK_SUMMARY"
if ! printf '%s' "$CHECK_SUMMARY" | grep -qx '缺少 0 · 漂移 0 · 多余 0 · 旧副本 0 · 待回传 0 · 未记血缘 0'; then
  echo "→ 仍有差异，请检查上面的清单" >&2
  exit 1
fi
echo "→ 快照已与主仓一致；MANIFEST.md 已重建。提交前看：git -C $MIRROR status --short"
