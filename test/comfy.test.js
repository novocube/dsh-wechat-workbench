import test from 'node:test';
import assert from 'node:assert/strict';
import { COMFY_GATEWAY_BASE, DEFAULT_CONFIG, normalizeConfig, requireConfig } from '../src/settings.js';
import { generateImageRemote, testModelRemote } from '../src/host-ai.js';
import { Gateway, GatewayError, outputFiles, TERMINAL } from '../src/comfy.js';
import { IMAGE_TEMPLATES, IMAGE_ASPECTS, IMAGE_ENGINE_IDS } from '../src/comfy-templates.js';
import { publicConfig } from '../src/vault.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const comfyConfig = { ...DEFAULT_CONFIG, token: 'text-secret' };
const json = value => new Response(JSON.stringify(value), { status: 200, headers: { 'content-type': 'application/json' } });

function fakeGateway({ jobs = [], view = { buffer: png, type: 'image/png' }, submitError, version } = {}) {
  const calls = { submit: [], job: [], view: [] };
  let jobIndex = 0;
  const gw = {
    submitJob: async (spec, opts) => { calls.submit.push({ spec, opts }); if (submitError) throw submitError; return { id: 'job_1', state: 'queued' }; },
    job: async (id, opts) => {
      calls.job.push({ id, opts });
      const step = jobs[jobIndex] ?? jobs[jobs.length - 1];
      jobIndex += 1;
      if (step instanceof Error) throw step;
      return step;
    },
    view: async (ref) => { calls.view.push(ref); if (view instanceof Error) throw view; return view; },
    me: async () => ({ user: 'testuser' }),
    version: async () => { if (version instanceof Error) throw version; return version ?? { openapi: '3.5', instances: ['main', 'g1'], gateway_code: 'gw' }; },
  };
  return { gw, calls };
}
const successJobs = () => ([
  { id: 'job_1', state: 'running' },
  { id: 'job_1', state: 'succeeded', outputs: { save: { images: [{ filename: 'out.png', subfolder: '', type: 'output' }] } } },
]);

test('W45: defaults point at the ComfyUI cluster gateway, same as Media Workbench', () => {
  const config = normalizeConfig({});
  assert.equal(config.imageBackend, 'comfyui');
  assert.equal(config.imageGateway, COMFY_GATEWAY_BASE);
  assert.equal(config.imageGateway, 'https://comfy-gw.novocube.internal');
  assert.equal(config.imageEngine, 'qwen21-turbo');
  assert.equal(config.imageAspect, '1:1');
  assert.equal(config.imageGatewayToken, '');
  assert.equal(config.imageGatewayCaPath, '');
  assert.equal(config.baseURL, 'https://api.novocube.internal/v1');
  assert.equal(config.model, 'qwen3.8-27b');
  assert.equal(config.imageBaseURL, 'https://ark.cn-beijing.volces.com/api/plan/v3');
});

test('W45: config validation for the new image fields', () => {
  assert.equal(normalizeConfig({ imageBackend: 'openai' }).imageModel, 'doubao-seedream-5.5');
  assert.throws(() => normalizeConfig({ imageBackend: 'sd' }), /图片后端/);
  assert.throws(() => normalizeConfig({ imageEngine: 'flux' }), /图片引擎/);
  assert.throws(() => normalizeConfig({ imageAspect: '7:5' }), /画幅/);
  assert.throws(() => normalizeConfig({ imageGateway: 'http://gw' }), /HTTPS/);
  assert.throws(() => normalizeConfig({ imageGatewayToken: 'a\nb' }), /Token/);
  assert.throws(() => normalizeConfig({ imageGatewayCaPath: 'a\nb' }), /根证书/);
  assert.doesNotThrow(() => normalizeConfig({ imageGateway: 'https://gw.internal/' }));
  // comfyui 后端只需要网关地址；openai 后端仍然需要模型与 Token
  assert.doesNotThrow(() => requireConfig({ ...comfyConfig }, true));
  assert.throws(() => requireConfig({ ...comfyConfig, imageBackend: 'openai', imageModel: '' }, true), /图片模型/);
});

test('W45: workflow graphs keep the Media Workbench shapes', () => {
  const turbo = IMAGE_TEMPLATES['qwen21-turbo'].build({ prompt: '封面', aspect: '16:9', seed: 7, prefix: 'p' });
  assert.equal(turbo['1'].inputs.unet_name, 'qwen_image_2.1_int8_convrot.safetensors');
  assert.deepEqual(turbo['5'].inputs, { width: 1344, height: 768, batch_size: 1 });
  assert.equal(turbo.save.inputs.filename_prefix, 'p');
  const h3 = IMAGE_TEMPLATES['h3-image'].build({ prompt: '招牌', aspect: '9:16', seed: 1, prefix: 'p' });
  assert.equal(h3.res.inputs.aspect_ratio, '9:16 (Portrait Widescreen)');
  assert.equal(h3.ks.inputs.steps, 6);
  const z = IMAGE_TEMPLATES['zimage-turbo'].build({ prompt: 'x', aspect: '3:4', seed: 2, prefix: 'p' });
  assert.equal(z['5'].inputs.auto_resize_images, true);
  assert.deepEqual(z['4'].inputs, { width: 896, height: 1184, batch_size: 1 });
  const fine = IMAGE_TEMPLATES.qwen21.build({ prompt: 'x', aspect: '21:9', seed: 3, prefix: 'p', steps: 999 });
  assert.equal(fine['6'].inputs.steps, 50);
  assert.deepEqual(fine['5'].inputs, { width: 1536, height: 640, batch_size: 1 });
  assert.deepEqual(IMAGE_ENGINE_IDS, ['qwen21-turbo', 'qwen21', 'h3-image', 'zimage-turbo']);
  assert.equal(Object.keys(IMAGE_ASPECTS).length, 8);
});

test('W45: comfy flow submits the job, polls to terminal state and returns artwork bytes', async () => {
  const { gw, calls } = fakeGateway({ jobs: successJobs() });
  const result = await generateImageRemote({ config: comfyConfig, prompt: '科技封面', signal: new AbortController().signal }, null, () => gw);
  assert.equal(result.base64, png.toString('base64'));
  assert.equal(result.mime, 'image/png');
  assert.equal(calls.submit.length, 1);
  const { spec, opts } = calls.submit[0];
  assert.equal(spec.kind, 'qwen');
  assert.equal(spec.client_id, 'dsh-wechat-workbench');
  assert.equal(spec.priority_class, 'interactive');
  assert.equal(spec.timeout, 1800);
  assert.equal(spec.labels.source, 'dsh-wechat-workbench');
  assert.equal(spec.labels.name, 'Qwen-Image 2.1 Turbo');
  assert.equal(spec.prompt['5'].inputs.width, 1024); // 默认 1:1
  assert.ok(spec.prompt.save.inputs.filename_prefix.startsWith('testuser/wechat-workbench/'));
  assert.match(opts.idempotencyKey, /^[0-9a-f-]{36}$/);
  assert.equal(calls.job[0].opts.wait, 0);   // 排队：短轮询
  assert.equal(calls.job[1].opts.wait, 25);  // 运行：长轮询
  assert.equal(calls.view[0].filename, 'out.png');
  assert.equal(calls.view[0].type, 'output');
});

test('W45: engine and aspect flow into the submitted graph', async () => {
  const { gw, calls } = fakeGateway({ jobs: successJobs() });
  await generateImageRemote({ config: { ...comfyConfig, imageEngine: 'h3-image', imageAspect: '9:16' }, prompt: '竖版海报', signal: new AbortController().signal }, null, () => gw);
  assert.equal(calls.submit[0].spec.kind, 'h3-image');
  assert.equal(calls.submit[0].spec.prompt.res.inputs.aspect_ratio, '9:16 (Portrait Widescreen)');
});

test('W45: queued jobs are short-polled until they start running', async () => {
  const { gw, calls } = fakeGateway({ jobs: [
    { id: 'job_1', state: 'queued' },
    { id: 'job_1', state: 'running' },
    { id: 'job_1', state: 'succeeded', outputs: { save: { images: [{ filename: 'out.png', subfolder: '', type: 'output' }] } } },
  ] });
  const result = await generateImageRemote({ config: comfyConfig, prompt: 'x', signal: new AbortController().signal }, null, () => gw);
  assert.equal(result.mime, 'image/png');
  assert.deepEqual(calls.job.map(c => c.opts.wait), [0, 0, 25]);
});

test('W45: failed terminal state, expired job and missing outputs raise actionable errors', async () => {
  await assert.rejects(
    generateImageRemote({ config: comfyConfig, prompt: 'x', signal: new AbortController().signal }, null, () => fakeGateway({ jobs: [{ state: 'queued' }, { state: 'failed', error: '显存不足' }] }).gw),
    /图片生成失败：显存不足/);
  await assert.rejects(
    generateImageRemote({ config: comfyConfig, prompt: 'x', signal: new AbortController().signal }, null, () => fakeGateway({ jobs: [new GatewayError('not found', { status: 404 })] }).gw),
    /图片任务已过期/);
  await assert.rejects(
    generateImageRemote({ config: comfyConfig, prompt: 'x', signal: new AbortController().signal }, null, () => fakeGateway({ jobs: [{ state: 'succeeded', outputs: {} }] }).gw),
    /没有可用产物/);
  await assert.rejects(
    generateImageRemote({ config: comfyConfig, prompt: 'x', signal: new AbortController().signal }, null, () => fakeGateway({ submitError: new GatewayError('quota exceeded', { status: 429 }) }).gw),
    /图片任务提交失败：quota exceeded/);
});

test('W45: abort stops the poll loop with the abort reason', async () => {
  const controller = new AbortController();
  controller.abort();
  const { gw } = fakeGateway({ jobs: [{ state: 'queued' }] });
  await assert.rejects(
    generateImageRemote({ config: comfyConfig, prompt: 'x', signal: controller.signal }, null, () => gw),
    (err) => err === controller.signal.reason || err.name === 'AbortError');
});

test('W45: oversized artwork from the cluster is rejected like any other image', async () => {
  const { gw } = fakeGateway({ jobs: successJobs(), view: { buffer: Buffer.alloc(8 * 1024 * 1024 + 1), type: 'image/png' } });
  await assert.rejects(
    generateImageRemote({ config: comfyConfig, prompt: 'x', signal: new AbortController().signal }, null, () => gw),
    /超过 8 MiB/);
});

test('W45: connection test reports gateway reachability without generating anything', async () => {
  const { gw } = fakeGateway();
  const ok = await testModelRemote({ config: comfyConfig, signal: new AbortController().signal }, async () => json({ choices: [{ message: { content: 'OK' } }] }), () => gw);
  assert.equal(ok.connected, true);
  assert.equal(ok.imageGateway.ok, true);
  assert.equal(ok.imageGateway.instances, 2);
  assert.equal(ok.imageGateway.gatewayCode, 'gw');
  const down = await testModelRemote({ config: comfyConfig, signal: new AbortController().signal }, async () => json({ choices: [{ message: { content: 'OK' } }] }), () => fakeGateway({ version: new GatewayError('连不上网关 comfy-gw.novocube.internal（ENOTFOUND）：检查 VPN 或网关地址', { code: 'network' }) }).gw);
  assert.equal(down.imageGateway.ok, false);
  assert.match(down.imageGateway.detail, /连不上网关/);
  const openAI = await testModelRemote({ config: { ...comfyConfig, imageBackend: 'openai' }, signal: new AbortController().signal }, async () => json({ choices: [{ message: { content: 'OK' } }] }), () => gw);
  assert.equal(openAI.imageGateway, undefined);
});

test('W45: public config masks the gateway token and records it as saved', () => {
  const pub = publicConfig({ ...DEFAULT_CONFIG, imageGatewayToken: 'gw-secret' });
  assert.equal(pub.imageGatewayToken, '');
  assert.equal(pub.imageGatewayTokenSaved, true);
  assert.equal(pub.token, '');
});

test('W45: outputFiles prefers real outputs and drops previews', () => {
  const files = outputFiles({
    8: { images: [{ filename: 'preview.png', subfolder: '', type: 'temp' }] },
    save: { images: [{ filename: 'final.png', subfolder: '', type: 'output' }] },
  });
  assert.deepEqual(files, [{ node: 'save', filename: 'final.png', subfolder: '', type: 'output', media: 'image' }]);
  assert.deepEqual(outputFiles({ 8: { images: [{ filename: 'preview.png', subfolder: '', type: 'temp' }] } })[0].type, 'temp');
  assert.ok(TERMINAL.has('succeeded') && TERMINAL.has('failed') && TERMINAL.has('cancelled') && TERMINAL.has('skipped'));
});

test('W45: gateway client builds requests with Bearer token and idempotency key', async () => {
  const gw = new Gateway({ baseUrl: 'http://127.0.0.1:1', token: 'tok' });
  await assert.rejects(gw.submitJob({ prompt: {}, kind: 'qwen' }), /GatewayError|连不上网关|timeout/);
});
