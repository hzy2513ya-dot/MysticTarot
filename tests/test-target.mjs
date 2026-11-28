const MAIN_DB_PORTS = new Set(['3000']);

export function resolveTestBase(fallback = 'http://127.0.0.1:3100') {
  return process.argv[2] || process.env.BASE_URL || fallback;
}

export function assertIsolatedTestBase(base) {
  if (process.env.ALLOW_MAIN_DB_TESTS === '1') return;
  let url;
  try {
    url = new URL(base);
  } catch {
    throw new Error(`Invalid BASE_URL: ${base}`);
  }
  if ((url.hostname === '127.0.0.1' || url.hostname === 'localhost') && MAIN_DB_PORTS.has(url.port)) {
    throw new Error(
      '拒绝在 3000 端口主库上运行浏览器测试。' +
      '请运行 tests/run-browser-suite.ps1（独立 3100 测试库），' +
      '或显式设置 ALLOW_MAIN_DB_TESTS=1。'
    );
  }
}
