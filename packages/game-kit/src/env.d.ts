/** Vite 注入的编译期环境（构建时由 vite/client 提供；这里给出最小形状，便于独立类型检查）。 */
interface ImportMetaEnv {
  readonly BASE_URL: string;
  readonly [key: string]: string | boolean | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
