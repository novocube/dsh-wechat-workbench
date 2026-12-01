import { ARK_BASE, requireConfig } from './settings.js';
import { articleMessages, parseArticle } from './ai.js';
import { inspectArtworkBytes, MAX_IMAGE_BYTES } from './artwork.js';
import { Gateway, GatewayError, outputFiles, TERMINAL } from './comfy.js';
import { IMAGE_TEMPLATES } from './comfy-templates.js';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
export async function readLimited(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) throw new Error('服务响应超过大小上限。');
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('服务响应超过大小上限。');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
async function remoteJSON(url, headers, body, signal, fetcher, limit = 1024 * 1024) {
  let response;
  try { response = await fetcher(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal, redirect: 'error' }); }
  catch { if (signal?.aborted) throw signal.reason; throw new Error('模型服务连接失败，请检查网络与 Base URL。'); }
  if (!response.ok) {
    let detail = '';
    try {
      const data = JSON.parse(new TextDecoder().decode(await readLimited(response,64*1024)));
      const error = data?.error;
      const code = typeof error?.code === 'string' && /^[A-Za-z0-9_.:-]{1,100}$/.test(error.code) ? error.code : '';
      const message = typeof error?.message === 'string' ? error.message.replace(/[\u0000-\u001f]/g,' ') : '';
      detail = [code,message].filter(Boolean).join(' · ');
      for (const secret of [headers.Authorization?.replace(/^Bearer /,''),headers['x-api-key']]) if (secret) detail = detail.replaceAll(secret,'[已隐藏]');
      detail = detail.slice(0,420);
    } catch {}
    throw new Error(`模型服务返回 HTTP ${response.status}${detail ? `：${detail}` : '，请检查 Token、模型 ID、权限或额度。'}`);
  }
  try { return JSON.parse(new TextDecoder().decode(await readLimited(response, limit))); }
  catch { throw new Error('模型响应无效或超过大小上限。'); }
}
export async function completeTextRemote({ config: raw, signal, messages }, fetcher = fetch) {
  const config = requireConfig(raw);
  let result, content;
  if (config.protocol === 'anthropic') {
    const userMessages = messages.slice(1).map(message => ({ ...message, content: Array.isArray(message.content) ? message.content.map(part => {
      if (part.type === 'text') return part;
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(part.image_url?.url || '');
      if (!match) throw new Error('图片素材格式无效。');
      return { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } };
    }) : message.content }));
    result = await remoteJSON(`${config.baseURL}/messages`, { 'x-api-key': config.token, 'anthropic-version': config.anthropicVersion }, { model: config.model, system: messages[0].content, messages: userMessages, max_tokens: 12000, stream: false }, signal, fetcher);
    if (result.stop_reason === 'max_tokens') throw new Error('模型输出被截断，请缩短文章后重试。');
    content = result.content?.filter(x => x.type === 'text').map(x => x.text).join('');
  } else {
    result = await remoteJSON(`${config.baseURL}/chat/completions`, { Authorization: `Bearer ${config.token}` }, { model: config.model, messages, stream: false }, signal, fetcher);
    if (result.choices?.[0]?.finish_reason === 'length') throw new Error('模型输出被截断，请缩短文章后重试。');
    content = result.choices?.[0]?.message?.content;
    if (Array.isArray(content)) content = content.filter(x => x.type === 'text').map(x => x.text).join('');
  }
  if (typeof content !== 'string') throw new Error('模型没有返回文字稿件。');
  return content;
}
export async function generateArticleRemote({ config, signal, ...context }, fetcher = fetch) {
  return parseArticle(await completeTextRemote({ config, signal, messages: articleMessages(context) }, fetcher));
}
/** One user-triggered text call; never test image generation or automatically retry. */
export async function testModelRemote({ config: raw, signal }, fetcher = fetch, gatewayFactory = defaultGatewayFactory) {
  const config = requireConfig(raw), started = Date.now();
  const messages = [{ role: 'user', content: '这是一次 API 连接测试。请只回复 OK，不作其他解释。' }];
  let result, content;
  if (config.protocol === 'anthropic') {
    result = await remoteJSON(`${config.baseURL}/messages`, { 'x-api-key': config.token, 'anthropic-version': config.anthropicVersion }, { model: config.model, messages, max_tokens: 256, stream: false }, signal, fetcher);
    content = result.content?.filter(x => x.type === 'text').map(x => x.text).join('');
  } else {
    result = await remoteJSON(`${config.baseURL}/chat/completions`, { Authorization: `Bearer ${config.token}` }, { model: config.model, messages, stream: false }, signal, fetcher);
    content = result.choices?.[0]?.message?.content;
    if (Array.isArray(content)) content = content.filter(x => x.type === 'text').map(x => x.text).join('');
  }
  if (typeof content !== 'string' || !content.trim()) throw new Error('模型接口已响应，但没有返回文字，请检查文字模型 ID 与输出配置。');
  const summary = { connected: true, model: config.model, protocol: config.protocol, latencyMs: Date.now() - started };
  // 只读探测图片网关可达性（version 不产生任何生成/费用），不改写配置。
  if (config.imageBackend === 'comfyui') {
    try {
      const info = await gatewayFactory(config).version();
      summary.imageGateway = { ok: true, instances: Number(Array.isArray(info?.instances) ? info.instances.length : 0) || undefined, gatewayCode: typeof info?.gateway_code === 'string' ? info.gateway_code : undefined };
    } catch (err) {
      summary.imageGateway = { ok: false, detail: gatewayReason(err) };
    }
  }
  return summary;
}
export async function generateImageRemote({ config: raw, prompt, signal }, fetcher = fetch, gatewayFactory = defaultGatewayFactory) {
  const config = requireConfig(raw, true);
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 10000) throw new Error('配图提示为空或过长。');
  if (config.imageBackend === 'comfyui') return generateImageComfy(config, prompt.trim(), signal, gatewayFactory);
  const result = await remoteJSON(`${config.imageBaseURL}/images/generations`, { Authorization: `Bearer ${config.imageToken || config.token}` }, { model: config.imageModel, prompt, size: config.imageSize, ...(config.imageBaseURL === ARK_BASE ? { output_format: 'jpeg', response_format: 'url', watermark: true } : { n: 1 }) }, signal, fetcher, 12 * 1024 * 1024);
  const item = result.data?.[0]; let bytes;
  if (typeof item?.b64_json === 'string') {
    if (item.b64_json.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(item.b64_json)) throw new Error('图片内容无效或超过 8 MiB。');
    bytes = Buffer.from(item.b64_json, 'base64');
  } else if (typeof item?.url === 'string') {
    let url; try { url = new URL(item.url); } catch { throw new Error('图片地址无效。'); }
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('仅支持 HTTPS 图片地址。');
    let image;
    try { image = await fetcher(url.href, { signal, redirect: 'error', credentials: 'omit' }); }
    catch { throw new Error('图片下载失败，请重试或使用模板配图。'); }
    if (!image.ok) { await image.body?.cancel(); throw new Error('图片下载失败。'); }
    bytes = await readLimited(image, MAX_IMAGE_BYTES);
  } else throw new Error('模型未返回可用图片。');
  return finishArtwork(bytes);
}

function finishArtwork(bytes) {
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error('图片内容无效或超过 8 MiB。');
  const { mime } = inspectArtworkBytes(bytes);
  return { base64: Buffer.from(bytes).toString('base64'), mime };
}

// —— ComfyUI 集群网关（comfy-gateway v3.5，与媒体工作台同一方法）——

function readCa(caPath) {
  try { return readFileSync(caPath.replace(/^~(?=\/|$)/, homedir())); }
  catch { throw new Error('图片网关根证书读取失败，请检查路径。'); }
}

function defaultGatewayFactory(config) {
  return new Gateway({ baseUrl: config.imageGateway, token: config.imageGatewayToken, ca: config.imageGatewayCaPath ? readCa(config.imageGatewayCaPath) : null });
}

function gatewayReason(err) {
  if (err instanceof GatewayError) return err.message;
  if (err?.name === 'AbortError') return '请求已取消';
  return '网络错误，请检查网关地址与 VPN';
}

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason);
  const timer = setTimeout(() => { cleanup(); resolve(); }, ms);
  const onAbort = () => { cleanup(); reject(signal.reason); };
  const cleanup = () => signal?.removeEventListener('abort', onAbort);
  signal?.addEventListener('abort', onAbort, { once: true });
});

// 网关用户名：产物必须存进 <用户>/ 目录，/comfy/view 才放行。按 token 缓存 10 分钟（与媒体工作台一致）。
const whoCache = new Map();
async function resolveUserDir(gw, token, signal) {
  const hit = whoCache.get(token);
  if (hit && Date.now() - hit.at < 600_000) return hit.user;
  let me;
  try { me = await gw.me(); }
  catch (err) {
    if (signal?.aborted) throw signal.reason;
    throw new Error(`图片任务提交失败：${gatewayReason(err)}`);
  }
  const user = String(me?.user || 'guest').replace(/[^\w.@-]/g, '_') || 'guest';
  whoCache.set(token, { user, at: Date.now() });
  return user;
}

/** 提交一张 ComfyUI 文生图任务，轮询到终态后从集群产物取回字节。 */
async function generateImageComfy(config, prompt, signal, gatewayFactory) {
  const template = IMAGE_TEMPLATES[config.imageEngine];
  if (!template) throw new Error('请选择受支持的图片引擎。');
  const gw = gatewayFactory(config);
  const seed = Math.floor(Math.random() * 2 ** 48);
  const user = await resolveUserDir(gw, config.imageGatewayToken, signal);
  const prefix = `${user}/wechat-workbench/${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
  const graph = template.build({ prompt, aspect: config.imageAspect, seed, prefix });
  let ack;
  try {
    ack = await gw.submitJob({ prompt: graph, kind: template.kind, priority_class: 'interactive', labels: { source: 'dsh-wechat-workbench', name: template.label }, client_id: 'dsh-wechat-workbench', timeout: 1800 }, { idempotencyKey: randomUUID() });
  } catch (err) {
    if (signal?.aborted) throw signal.reason;
    throw new Error(`图片任务提交失败：${gatewayReason(err)}`);
  }
  let job, running = false, failures = 0;
  for (;;) {
    if (signal?.aborted) throw signal.reason;
    try {
      // 排队时短轮询才能看到状态切换，开跑之后长轮询到终态（与媒体工作台同一节奏）。
      job = await gw.job(ack.id, { wait: running ? 25 : 0, signal });
      failures = 0;
    } catch (err) {
      if (signal?.aborted) throw signal.reason;
      if (err instanceof GatewayError && err.status === 404) throw new Error('图片任务已过期或不存在，请重新生成。');
      failures += 1;
      if (failures > 15) throw new Error(`图片任务状态查询失败：${gatewayReason(err)}`);
      await sleep(Math.min(30_000, 2000 * failures), signal);
      continue;
    }
    if (job.state === 'succeeded') break;
    if (TERMINAL.has(job.state)) throw new Error(`图片生成失败：${String(job.error || '').slice(0, 300) || '集群未返回原因，请重试。'}`);
    running = job.state === 'running';
    if (!running) await sleep(2000, signal);
  }
  // 网关返回的产物顺序不固定：按保存节点名排序后取第一张图。
  const refs = outputFiles(job.outputs).filter(f => f.media === 'image').sort((a, b) => String(a.node).localeCompare(String(b.node), 'en', { numeric: true }));
  if (!refs.length) throw new Error('图片任务完成但没有可用产物，请重试生成。');
  let buffer;
  try { ({ buffer } = await gw.view(refs[0])); }
  catch (err) {
    if (signal?.aborted) throw signal.reason;
    throw new Error(`图片产物下载失败：${gatewayReason(err)}`);
  }
  return finishArtwork(buffer);
}
