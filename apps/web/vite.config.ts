import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// 线上部署在 https://thinktwice.top/bgx/，所有资源与 API 都带 /bgx 前缀。
const BASE = '/bgx/';
const protocolSource = path.resolve(__dirname, '../../packages/protocol/src');
const kitSource = path.resolve(__dirname, '../../packages/game-kit/src');
const seasonsSource = path.resolve(__dirname, '../../../bgx_seasons/src');
const localServer = process.env.BGX_SERVER_URL || 'http://127.0.0.1:8787';
const proxy = {
  [`${BASE}api`]: {
    target: localServer,
    changeOrigin: false,
    rewrite: (path: string) => path.replace(/^\/bgx/, ''),
  },
  [`${BASE}socket.io`]: {
    target: localServer.replace(/^http/, 'ws'),
    ws: true,
    rewrite: (path: string) => path.replace(/^\/bgx/, ''),
  },
};

export default defineConfig({
  base: BASE,
  plugins: [react()],
  resolve: {
    alias: [
      // Workspace rules must stay live; prebundled copies can retain old costs.
      { find: /^@bgx\/protocol$/, replacement: path.join(protocolSource, 'index.ts') },
      { find: /^@bgx\/protocol\/(.+)$/, replacement: `${protocolSource}/$1.ts` },
      // 四季物语在独立仓库 bgx_seasons（workspace 外部成员 ../bgx_seasons），用源码而不是 dist，改完即生效。
      { find: /^@bgx\/seasons\/web$/, replacement: path.join(seasonsSource, 'web/index.tsx') },
      { find: /^@bgx\/seasons\/web\/(.+)$/, replacement: `${seasonsSource}/web/$1.tsx` },
      { find: /^@bgx\/seasons\/protocol$/, replacement: path.join(seasonsSource, 'protocol/index.ts') },
      { find: /^@bgx\/seasons\/protocol\/(.+)$/, replacement: `${seasonsSource}/protocol/$1.ts` },
      { find: /^@bgx\/game-kit\/(server|random|web|use-dialog|api)$/, replacement: `${kitSource}/$1.ts` },
      { find: /^@bgx\/game-kit\/feedback$/, replacement: path.join(kitSource, 'feedback/FeedbackDialog.tsx') },
    ],
    dedupe: ['react', 'react-dom'],
  },
  optimizeDeps: {
    exclude: ['@bgx/protocol', '@bgx/seasons', '@bgx/game-kit'],
    include: [
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'react',
      'react-dom',
      'react-router-dom',
    ],
  },
  server: {
    port: 5173,
    proxy,
    fs: {
      // 四季物语的源码在 workspace 外部成员 ../../../bgx_seasons 里（DSH_workspace/bgx_seasons）。
      allow: [path.resolve(__dirname, '../../..')],
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
    host: '127.0.0.1',
    allowedHosts: ['127.0.0.1'],
    proxy,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        // 2026-12-26 B44：React 运行时单独成 chunk，页面代码更新时浏览器可继续复用。
        // 只收 React 生态，避免把有依赖关系的库拆散后出现跨 chunk 循环引用。
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return undefined;
          const rest = id.split('/node_modules/').pop() ?? '';
          const parts = rest.split('/');
          const name = parts[0]?.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
          if (
            name === 'react' ||
            name === 'react-dom' ||
            name === 'scheduler' ||
            name === 'react-router' ||
            name === 'react-router-dom'
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  // 应用代码全部是 ESM；两个第三方运行时包仍是 CommonJS，交给
  // Rollup 按 Node 的 CJS 规则转换，不能在浏览器构建里当成 ESM 分析。
  ssr: {
    noExternal: [],
  },
});
