import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * 把 public/assets/audio/voice/*.mp3（macOS say 离线合成的原创念白）内联成 data URI。
 * 好处：标准构建与单文件构建都完全离线，不依赖运行时 fetch 音频文件，
 * dist-single/index.html 双击 file:// 也能发声。
 */
function voiceClipsPlugin(): Plugin {
  const virtualId = 'virtual:voice-clips';
  const resolved = '\0' + virtualId;
  const dir = path.join(root, 'public/assets/audio/voice');
  return {
    name: 'campfire-voice-clips',
    resolveId(id) {
      if (id === virtualId) return resolved;
      return null;
    },
    load(id) {
      if (id !== resolved) return null;
      const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort() : [];
      const entries = files.map((f) => {
        const b64 = fs.readFileSync(path.join(dir, f)).toString('base64');
        return `  ${JSON.stringify(f.replace(/\.mp3$/, ''))}: ${JSON.stringify('data:audio/mpeg;base64,' + b64)}`;
      });
      this.addWatchFile(dir);
      return `export const VOICE_CLIPS: Record<string, string> = {\n${entries.join(',\n')}\n};\nexport default VOICE_CLIPS;\n`;
    },
  };
}

export default defineConfig(() => {
  const single = process.env.SINGLEFILE === '1';
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
  return {
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    plugins: [voiceClipsPlugin(), ...(single ? [viteSingleFile({ removeViteModuleLoader: true })] : [])],
    server: { host: '127.0.0.1', port: 5173 },
    preview: { host: '127.0.0.1' },
    build: {
      target: 'es2020',
      assetsInlineLimit: 100_000,
      chunkSizeWarningLimit: 2000,
      cssCodeSplit: !single,
      sourcemap: false,
    },
  };
});
