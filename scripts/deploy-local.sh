#!/usr/bin/env bash
# 四季物语快速部署：protocol/server/web 构建（限内存）→ /opt/bgx/app + /var/www/bgx → 重启 bgx
# 可重复执行。用户已授权「有改动就直接部署」。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR=/opt/bgx/app
WEB_DIR=/var/www/bgx

cd "$ROOT"

avail_kb=$(awk '/MemAvailable/ {print $2}' /proc/meminfo)
if [ "${avail_kb:-0}" -lt 250000 ]; then
  echo "MemAvailable 只有 $((avail_kb / 1024))MB，低于 250MB，先停其他占用再部署" >&2
  exit 1
fi
echo "==> MemAvailable: $((avail_kb / 1024))MB"

echo "==> 构建 protocol"
NODE_OPTIONS=--max-old-space-size=320 pnpm --filter @bgx/protocol build

echo "==> 构建 game-kit"
NODE_OPTIONS=--max-old-space-size=320 pnpm --filter @bgx/game-kit build

echo "==> 构建 seasons（独立仓库，被 server/web 以 workspace 包引用）"
NODE_OPTIONS=--max-old-space-size=384 pnpm --filter @bgx/seasons build

echo "==> 构建 server"
NODE_OPTIONS=--max-old-space-size=384 pnpm --filter @bgx/server build

echo "==> 构建 web"
NODE_OPTIONS=--max-old-space-size=512 pnpm --filter @bgx/web build

echo "==> 部署前端 → $WEB_DIR"
sudo rsync -a --delete --chmod=D755,F644 apps/web/dist/ "$WEB_DIR/"

echo "==> 部署服务端 → $APP_DIR"
# 插件是宿主之外的独立仓库：宿主 rsync 排除它，下面单独复制 dist/docs。
sudo rsync -a --delete --chmod=D755,F644 \
  --exclude '.git' \
  --exclude 'data' \
  --exclude 'apps/web/src' \
  --exclude 'apps/web/dist' \
  --exclude 'bgx_seasons' \
  "$ROOT"/ "$APP_DIR"/

SEASONS_SRC="$(cd "$ROOT/../bgx_seasons" && pwd)"
echo "==> 部署 seasons → $APP_DIR/bgx_seasons（源：$SEASONS_SRC）"
sudo mkdir -p "$APP_DIR/bgx_seasons"
sudo rsync -a --delete --chmod=D755,F644 \
  --exclude '.git' \
  --exclude 'node_modules' \
  --exclude 'src' \
  --exclude 'tsconfig.json' \
  --exclude 'tsconfig.web.json' \
  --exclude 'docs/reference' \
  "$SEASONS_SRC/" "$APP_DIR/bgx_seasons"/

# 运行时 /opt 里的包必须自洽：插件依赖 app 内 packages，宿主 apps 指向 app 内插件。
sudo mkdir -p "$APP_DIR/bgx_seasons/node_modules/@bgx"
sudo ln -sfn ../../../packages/game-kit "$APP_DIR/bgx_seasons/node_modules/@bgx/game-kit"
sudo ln -sfn ../../../packages/protocol "$APP_DIR/bgx_seasons/node_modules/@bgx/protocol"
zod_dir="$(find "$APP_DIR/node_modules/.pnpm" -maxdepth 1 -type d -name 'zod@*' | head -1)"
if [ -n "$zod_dir" ]; then
  sudo ln -sfn "$(realpath --relative-to="$APP_DIR/bgx_seasons/node_modules" "$zod_dir/node_modules/zod")" \
    "$APP_DIR/bgx_seasons/node_modules/zod"
fi
for pkg in server web; do
  sudo mkdir -p "$APP_DIR/apps/$pkg/node_modules/@bgx"
  sudo ln -sfn ../../../../bgx_seasons "$APP_DIR/apps/$pkg/node_modules/@bgx/seasons"
done

echo "==> 重启 bgx"
sudo systemctl restart bgx
sleep 2

echo "==> 健康检查"
curl -fsS "http://127.0.0.1:8787/healthz"
echo
curl -fsS "http://127.0.0.1:8787/api/games" | head -c 120
echo
echo "==> 完成：$(date '+%Y-%m-%d %H:%M:%S')"
