/** 小工具：确保 vite preview（dist 构建，端口 4173）可用；如已被占用则直接复用；脚本结束时可选关闭自己启动的进程。 */
import { spawn } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function reachable(url) {
  try {
    const r = await fetch(url, { method: 'GET' });
    return r.ok;
  } catch {
    return false;
  }
}

export async function ensurePreview(port = 4173) {
  const url = `http://127.0.0.1:${port}`;
  if (await reachable(url)) return { url, stop: () => {}, started: false };
  // detached → 自成进程组，stop() 时可连同 vite 子进程一起结束，避免残留占用端口
  const child = spawn('pnpm', ['exec', 'vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true });
  for (let i = 0; i < 60; i++) {
    if (await reachable(url)) return { url, stop: () => { try { process.kill(-child.pid); } catch { /* ignore */ } }, started: true };
    await sleep(250);
  }
  try { process.kill(-child.pid); } catch { /* ignore */ }
  throw new Error(`preview 服务未能在 ${url} 启动：请先运行 pnpm build`);
}

export { sleep };
