import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {readDshModelConfig,publicDshModel} from '../src/dsh-default.js';
import {requireConfig,DEFAULT_CONFIG} from '../src/settings.js';
import {createHandler} from '../src/host.js';
import {createVault} from '../src/vault.js';
import {createDraftStore} from '../src/draft-store.js';

const temp = mkdtempSync(join(tmpdir(), 'dsh-default-'));
const cleanup = () => rmSync(temp, { recursive: true, force: true });
try {

const profileFiles = (base, patch) => {
  const dir = join(temp, `p${Math.random().toString(36).slice(2)}`);
  mkdirSync(dir, { recursive: true });
  if (base !== null) writeFileSync(join(dir, 'cordis.yml'), base);
  if (patch !== null) writeFileSync(join(dir, 'cordis.patch.yml'), patch);
  return dir;
};

const PATCH = `
- id: agent-default-model
  config:
    provider: novocube-qwen
    model: qwen3.8-27b
- id: llm-pi-ai
  config:
    providers:
      novocube-qwen:
        apiKeyEnv: TEST_QWEN_KEY
        displayName: NovoCube Qwen3.8-27B
        api: openai-completions
        baseURL: http://192.168.3.143:30000/v1
        models:
          - id: qwen3.8-27b
            name: Qwen3.8-27B
`;

test('W55: 解析 DSH profile 的 agent-default-model（patch 覆盖 base，providers 深合并）', () => {
  const base = `
- id: llm-pi-ai
  config:
    providers:
      legacy-provider:
        apiKeyEnv: LEGACY_KEY
        api: openai-completions
        baseURL: https://legacy.example/v1
- id: agent-default-model
  config:
    provider: legacy-provider
    model: legacy-model
`;
  const dir = profileFiles(base, PATCH);
  const value = readDshModelConfig({ env: { TEST_QWEN_KEY: 'k-1' }, profileDir: dir });
  assert.deepEqual(value, { protocol: 'openai', baseURL: 'http://192.168.3.143:30000/v1', model: 'qwen3.8-27b', token: 'k-1', providerId: 'novocube-qwen', providerName: 'NovoCube Qwen3.8-27B' });
  // 两个 key 都在时，默认模型跟随 patch 的 agent-default-model（而非 base 的 legacy-provider）
  const overridden = readDshModelConfig({ env: { LEGACY_KEY: 'k-2', TEST_QWEN_KEY: 'k-1' }, profileDir: dir });
  assert.equal(overridden.providerId, 'novocube-qwen');
});

test('W55: 缺 profile 目录 / 缺密钥 / 非 OpenAI 协议 / 非法地址 均返回 null', () => {
  const dir = profileFiles(null, PATCH);
  assert.equal(readDshModelConfig({ env: {}, profileDir: null }), null, '无 profile 目录');
  assert.equal(readDshModelConfig({ env: {}, profileDir: dir }), null, '缺少环境变量密钥');
  const badApi = profileFiles(null, PATCH.replace('openai-completions', 'anthropic-messages'));
  assert.equal(readDshModelConfig({ env: { TEST_QWEN_KEY: 'k' }, profileDir: badApi }), null, '非 OpenAI 兼容协议');
  const badUrl = profileFiles(null, PATCH.replace('http://192.168.3.143:30000/v1', 'ftp://192.168.3.143/v1'));
  assert.equal(readDshModelConfig({ env: { TEST_QWEN_KEY: 'k' }, profileDir: badUrl }), null, '非法协议地址');
  const userinfo = profileFiles(null, PATCH.replace('http://192.168.3.143:30000/v1', 'https://user:pass@example.com/v1'));
  assert.equal(readDshModelConfig({ env: { TEST_QWEN_KEY: 'k' }, profileDir: userinfo }), null, '地址含凭据');
  const noDef = profileFiles(null, '- id: llm-pi-ai\n  config:\n    providers:\n      p: {apiKeyEnv: K, api: openai-completions, baseURL: https://x.example/v1}\n');
  assert.equal(readDshModelConfig({ env: { K: 'k' }, profileDir: noDef }), null, '缺少 agent-default-model');
});

test('W55: publicDshModel 不含 token', () => {
  const value = readDshModelConfig({ env: { TEST_QWEN_KEY: 'secret-key' }, profileDir: profileFiles(null, PATCH) });
  const publicInfo = publicDshModel(value);
  assert.equal(publicInfo.available, true);
  assert.equal(JSON.stringify(publicInfo).includes('secret-key'), false);
  assert.deepEqual(publicDshModel(null), { available: false });
});

test('W55: requireConfig 只放行带 dshDefault 标记的内网 http 地址', () => {
  const withFlag = { ...DEFAULT_CONFIG, baseURL: 'http://192.168.3.143:30000/v1', token: 'k', dshDefault: true };
  assert.equal(requireConfig(withFlag).baseURL, 'http://192.168.3.143:30000/v1');
  assert.throws(() => requireConfig({ ...DEFAULT_CONFIG, baseURL: 'http://192.168.3.143:30000/v1', token: 'k' }), /HTTPS/);
  assert.throws(() => requireConfig({ ...DEFAULT_CONFIG, token: '' }), /文字模型/);
});

const articleJSON = JSON.stringify({ title: '标题', summary: '摘要', author: '', body: '正文段落。\n\n## 小节\n\n内容。', coverPrompt: '封面', illustrationPrompt: '配图' });
const openAIResponse = (content = articleJSON) => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] }), { status: 200, headers: { 'content-type': 'application/json' } });

async function withServer(handler, fn) {
  const server = createServer(handler.handle);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { return await fn(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); handler.close(); }
}
const ctx = { connection: { requestRejection: async () => null }, webServer: {}, credentials: {}, effect: () => () => {} };
const memoryCredentials = () => {
  let record;
  return { readRecord: async () => record, modifyRecord: async (_, mutate) => { record = await mutate(record); return record; } };
};
const fakeDrafts = { list: async () => [], get: async () => null, save: async b => b, rename: async b => b, delete: async () => ({}), close: async () => {} };

test('W55: article 无用户 Token 时走 DSH 配置模型；dsh-default 端点公开信息不含 Token', async () => {
  const dsh = readDshModelConfig({ env: { TEST_QWEN_KEY: 'dsh-key' }, profileDir: profileFiles(null, PATCH) });
  const calls = [];
  const fetcher = async (url, options) => { calls.push({ url, auth: options.headers.Authorization }); return openAIResponse(); };
  const handler = createHandler(ctx, fetcher, createVault(memoryCredentials()), fakeDrafts, () => dsh);
  await withServer(handler, async base => {
    const info = await (await fetch(`${base}/wechat-workbench/api/dsh-default`)).json();
    assert.deepEqual(info, { available: true, providerId: 'novocube-qwen', providerName: 'NovoCube Qwen3.8-27B', model: 'qwen3.8-27b', baseURL: 'http://192.168.3.143:30000/v1' });
    const res = await fetch(`${base}/wechat-workbench/api/article`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ config: { ...DEFAULT_CONFIG }, input: { title: '', author: '', summary: '', body: '素材正文' }, preferences: { styles: ['tech'], audiences: ['enterprise'], mode: 'ai', imageMode: 'template', lessAITone: false, visualReference: false } }) });
    assert.equal(res.status, 200, await res.text());
    assert.ok(calls.length >= 1);
    assert.equal(calls[0].url, 'http://192.168.3.143:30000/v1/chat/completions', '应请求 DSH 配置的地址');
    assert.equal(calls[0].auth, 'Bearer dsh-key', '应使用 DSH 进程环境里的密钥');
  });
});

test('W55: 用户已保存 Token 时优先用户配置，不走 DSH 默认', async () => {
  const dsh = readDshModelConfig({ env: { TEST_QWEN_KEY: 'dsh-key' }, profileDir: profileFiles(null, PATCH) });
  const credentials = memoryCredentials();
  const vault = createVault(credentials);
  await vault.save({ ...DEFAULT_CONFIG, token: 'user-token', baseURL: 'https://user.example/v1', model: 'user-model' });
  const calls = [];
  const fetcher = async (url, options) => { calls.push({ url, auth: options.headers.Authorization }); return openAIResponse(); };
  const handler = createHandler(ctx, fetcher, vault, fakeDrafts, () => dsh);
  await withServer(handler, async base => {
    const res = await fetch(`${base}/wechat-workbench/api/article`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ config: {}, input: { title: '', author: '', summary: '', body: '素材正文' }, preferences: { styles: ['tech'], audiences: ['enterprise'], mode: 'ai', imageMode: 'template', lessAITone: false, visualReference: false } }) });
    assert.equal(res.status, 200, await res.text());
    assert.equal(calls[0].url, 'https://user.example/v1/chat/completions');
    assert.equal(calls[0].auth, 'Bearer user-token');
  });
});

test('W55: DSH 默认不可用时 article 回落到原有「缺少 Token」错误', async () => {
  const calls = [];
  const fetcher = async (url, options) => { calls.push(url); return openAIResponse(); };
  const handler = createHandler(ctx, fetcher, createVault(memoryCredentials()), fakeDrafts, () => null);
  await withServer(handler, async base => {
    const info = await (await fetch(`${base}/wechat-workbench/api/dsh-default`)).json();
    assert.deepEqual(info, { available: false });
    const res = await fetch(`${base}/wechat-workbench/api/article`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ config: {}, input: { title: '', author: '', summary: '', body: '素材正文' }, preferences: { styles: ['tech'], audiences: ['enterprise'], mode: 'ai', imageMode: 'template', lessAITone: false, visualReference: false } }) });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.match(data.error, /Token/);
    assert.equal(calls.length, 0, '不得发出任何模型请求');
  });
});

} finally { cleanup(); }
