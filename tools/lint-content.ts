/**
 * 内容 lint：pnpm lint:content
 * 校验 content/*.json 的字段完整、引用一致、适龄、原创笔画与音频清单，并核对念白文件与 provenance。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { content } from '../src/content';
import { lintContent } from '../src/content/lint';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const res = lintContent(content);
const extra: { code: string; path: string; message: string }[] = [];

// 念白文件必须存在
const voiceDir = path.join(root, 'public/assets/audio/voice');
for (const key of Object.keys(content.audio.voices)) {
  const f = path.join(voiceDir, `${key}.mp3`);
  if (!fs.existsSync(f)) extra.push({ code: 'voice.file.missing', path: `audio.voices.${key}`, message: `缺少念白文件 ${path.relative(root, f)}` });
}

// provenance 必须覆盖每个念白文件
const provPath = path.join(root, 'public/assets/provenance.csv');
if (!fs.existsSync(provPath)) {
  extra.push({ code: 'provenance.missing', path: 'public/assets/provenance.csv', message: '缺少 provenance.csv' });
} else {
  const prov = fs.readFileSync(provPath, 'utf8');
  for (const key of Object.keys(content.audio.voices)) {
    if (!prov.includes(`${key}.mp3`)) extra.push({ code: 'provenance.voice', path: `audio.voices.${key}`, message: `provenance.csv 未记录 ${key}.mp3` });
  }
  if (/arphic|hanzi-writer|makemeahanzi/i.test(prov)) {
    extra.push({ code: 'provenance.forbidden', path: 'provenance.csv', message: 'provenance 出现了被禁用的第三方笔画数据来源' });
  }
}

const errors = [...res.errors, ...extra];
const { stats } = res;

console.log('── 篝火计划 · 内容台账 ──');
console.log(`字: ${stats.chars} 个 | 笔画路径: ${stats.strokeTotal} 条 | 居民: ${stats.residents} 位 | 互动点: ${stats.hotspots} 个 | 念白: ${stats.voiceClips} 条`);
console.log(`chars: ${content.chars.chars.map((c) => `${c.char}(${c.pinyin}, ${c.strokeCount}画, ${c.role})`).join('  ')}`);
console.log('');
if (res.warnings.length) {
  console.log(`⚠ 提示 ${res.warnings.length} 条：`);
  for (const w of res.warnings) console.log(`  [${w.code}] ${w.path}: ${w.message}`);
  console.log('');
}
if (errors.length) {
  console.error(`✗ 内容 lint 失败：${errors.length} 个错误`);
  for (const e of errors) console.error(`  [${e.code}] ${e.path}: ${e.message}`);
  process.exit(1);
}
console.log('✓ 内容 lint 通过（0 error）');
