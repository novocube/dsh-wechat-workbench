import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync, mkdirSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

// W53: dist/host.js 必须运行时零外部 npm 依赖——gifenc/parse5/zod 内联，
// 本地目录安装被 profile 侧 pnpm 裁剪 node_modules 后仍可加载（任何安装方式都不得报 ERR_MODULE_NOT_FOUND）。
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const bundlePath = join(root, 'dist', 'host.js');

test('W53: dist/host.js 已构建', () => {
  assert.ok(readFileSync(bundlePath, 'utf8').length > 1000, 'dist/host.js 不存在或过小，先运行 npm run build');
});

test('W53: dist/host.js 不引用任何外部 npm 包（只允许 node: 内置模块）', () => {
  const source = readFileSync(bundlePath, 'utf8');
  const bareImports = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)(["'])(?!node:)(gifenc|parse5|zod|@deepseek-ai\/[^"']+|react)(["'])/g;
  const offenders = [...source.matchAll(bareImports)].map((m) => m[0]);
  assert.deepEqual(offenders, [], `bundle 仍引用外部包：${offenders.join(' | ')}`);
});

test('W53: dist/host.js 可在无 node_modules 的隔离目录被 Node 直接导入', () => {
  const dir = join(tmpdir(), `ww-host-iso-${process.pid}-${Date.now()}`);
  rmSync(dir, {recursive: true, force: true});
  try {
    mkdirSync(dir, {recursive: true});
    cpSync(bundlePath, join(dir, 'host.js'));
    const code = `import * as m from ${JSON.stringify(pathToFileURL(join(dir, 'host.js')).href)};
if (typeof m.apply !== 'function') throw new Error('缺少 apply 导出');
if (!Array.isArray(m.inject) || !m.inject.includes('storageDomain')) throw new Error('缺少 inject 导出');
if (typeof m.createHandler !== 'function') throw new Error('缺少 createHandler 导出');
console.log('isolated-ok');`;
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', code], {encoding: 'utf8'});
    assert.match(output, /isolated-ok/);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
