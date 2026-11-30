import { ARK_BASE, requireConfig } from './settings.js';
import { articleMessages, parseArticle } from './ai.js';
import { inspectArtworkBytes, MAX_IMAGE_BYTES } from './artwork.js';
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
export async function generateArticleRemote({ config: raw, signal, ...context }, fetcher = fetch) {
  const config = requireConfig(raw), messages = articleMessages(context);
  let result, content;
  if (config.protocol === 'anthropic') {
    result = await remoteJSON(`${config.baseURL}/messages`, { 'x-api-key': config.token, 'anthropic-version': config.anthropicVersion }, { model: config.model, system: messages[0].content, messages: messages.slice(1), max_tokens: 12000, stream: false }, signal, fetcher);
    if (result.stop_reason === 'max_tokens') throw new Error('模型输出被截断，请缩短文章后重试。');
    content = result.content?.filter(x => x.type === 'text').map(x => x.text).join('');
  } else {
    result = await remoteJSON(`${config.baseURL}/chat/completions`, { Authorization: `Bearer ${config.token}` }, { model: config.model, messages, stream: false }, signal, fetcher);
    if (result.choices?.[0]?.finish_reason === 'length') throw new Error('模型输出被截断，请缩短文章后重试。');
    content = result.choices?.[0]?.message?.content;
    if (Array.isArray(content)) content = content.filter(x => x.type === 'text').map(x => x.text).join('');
  }
  if (typeof content !== 'string') throw new Error('模型没有返回文字稿件。');
  return parseArticle(content);
}
/** One user-triggered text call; never test image generation or automatically retry. */
export async function testModelRemote({ config: raw, signal }, fetcher = fetch) {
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
  return { connected: true, model: config.model, protocol: config.protocol, latencyMs: Date.now() - started };
}
export async function generateImageRemote({ config: raw, prompt, signal }, fetcher = fetch) {
  const config = requireConfig(raw, true);
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 10000) throw new Error('配图提示为空或过长。');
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
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) throw new Error('图片内容无效或超过 8 MiB。');
  const { mime } = inspectArtworkBytes(bytes);
  return { base64: Buffer.from(bytes).toString('base64'), mime };
}
