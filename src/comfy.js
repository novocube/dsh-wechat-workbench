// comfy-gateway 调度网关客户端（v3.5 接口）。
// 与 @novocube/dsh-media-workbench 的 gateway.js 同一方法（MIT 协议，同源移植并裁剪到文生图所需）：
// 用 node:http/https 而不是 fetch：网关内网域名 *.novocube.internal 是集群自签 CA，需要按请求带 ca。
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { randomUUID } from 'node:crypto';

export class GatewayError extends Error {
  constructor(message, { status = 0, code = '', retryable = false, retryAfter = 0 } = {}) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.retryAfter = retryAfter;
  }
}

/** 把网关错误体 {error:{code,message}} 或任意文本变成一句话。 */
export function errorMessage(status, raw) {
  let data = null;
  try { data = JSON.parse(raw); } catch {}
  const err = data?.error;
  if (err && typeof err === 'object') return { message: String(err.message || err.code || `HTTP ${status}`).slice(0, 400), code: String(err.code || '') };
  if (typeof err === 'string') return { message: err.slice(0, 400), code: '' };
  if (data?.node_errors && Object.keys(data.node_errors).length) return { message: `节点错误：${JSON.stringify(data.node_errors).slice(0, 380)}`, code: 'node_errors' };
  const text = String(raw || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return { message: text.slice(0, 300) || `HTTP ${status}`, code: '' };
}

function friendly(err, host) {
  if (err?.name === 'TimeoutError' || err?.message === 'timeout') return new GatewayError(`连接网关超时（${host}）`, { retryable: true, code: 'timeout' });
  if (err?.name === 'AbortError') return err;
  const code = err?.code || '';
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code)) return new GatewayError(`网关证书不受信任（${code}）：在图片配置里填集群根证书路径`, { code: 'cert' });
  if (['ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'ECONNRESET', 'EAI_AGAIN', 'ETIMEDOUT', 'EPIPE'].includes(code)) {
    return new GatewayError(`连不上网关 ${host}（${code}）：检查 VPN 或网关地址`, { code: 'network', retryable: true });
  }
  return err;
}

export class Gateway {
  /**
   * @param {{baseUrl: string, token?: string, ca?: string|Buffer|null, timeoutMs?: number}} options
   */
  constructor({ baseUrl, token = '', ca = null, timeoutMs = 30_000 }) {
    this.base = new URL(String(baseUrl).replace(/\/+$/, '') + '/');
    this.token = token;
    this.ca = ca;
    this.timeoutMs = timeoutMs;
  }

  /** 发一个请求。返回 {status, headers, body: Buffer}。 */
  raw(method, path, { query, json, body, headers = {}, timeoutMs, signal } = {}) {
    const url = new URL(path.replace(/^\/+/, ''), this.base);
    for (const [k, v] of Object.entries(query || {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    const head = { accept: 'application/json', 'user-agent': 'dsh-wechat-workbench', ...headers };
    if (this.token) head.authorization = `Bearer ${this.token}`;
    let payload = body;
    if (json !== undefined) {
      payload = Buffer.from(JSON.stringify(json));
      head['content-type'] = 'application/json';
    }
    if (payload) head['content-length'] = payload.length;
    const lib = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const options = { method, headers: head };
    if (url.protocol === 'https:' && this.ca) options.ca = this.ca;
    const limit = timeoutMs ?? this.timeoutMs;
    return new Promise((resolve, reject) => {
      const req = lib(url, options, (res) => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      });
      const timer = setTimeout(() => req.destroy(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), limit);
      req.on('close', () => clearTimeout(timer));
      req.on('error', (err) => reject(friendly(err, this.base.host)));
      if (signal) {
        if (signal.aborted) req.destroy(signal.reason);
        else signal.addEventListener('abort', () => req.destroy(signal.reason), { once: true });
      }
      if (payload) req.write(payload);
      req.end();
    });
  }

  async call(method, path, options = {}) {
    const res = await this.raw(method, path, options);
    const text = res.body.toString('utf8');
    if (res.status >= 400) {
      const { message, code } = errorMessage(res.status, text);
      const retryAfter = Number(res.headers['retry-after']) || 0;
      throw new GatewayError(message, { status: res.status, code, retryable: res.status === 429 || res.status >= 500, retryAfter });
    }
    if (!text) return null;
    try { return JSON.parse(text); } catch { return text; }
  }

  // —— 只读 ——
  version() { return this.call('GET', 'v1/version', { timeoutMs: 8000 }); }
  /** 当前身份：产物要存进 <用户>/ 目录，/comfy/view 才放行。 */
  me() { return this.call('GET', 'v1/tenants/me', { timeoutMs: 8000 }); }

  /** 任务状态；wait 秒数 >0 时长轮询直到终态（网关上限 120）。 */
  job(id, { wait = 0, signal } = {}) {
    return this.call('GET', `v1/jobs/${encodeURIComponent(id)}`, { query: wait ? { wait } : {}, timeoutMs: (wait + 15) * 1000, signal });
  }

  // —— 写 ——
  /** 提交一张 API 格式的图。幂等键保证网络重试不会重复提交。 */
  submitJob(spec, { idempotencyKey = randomUUID() } = {}) {
    return this.call('POST', 'v1/jobs', { json: spec, headers: { 'idempotency-key': idempotencyKey }, timeoutMs: 30_000 });
  }

  /** 取产物字节（/comfy/view 原样转发给在线实例；共享 outputs，哪个实例都一样）。
   * 经 VPN 到网关单条连接较慢，并行按 Range 分段取能快 7 倍：
   * 先取第一段拿到总长度，剩下的切成最多 PARTS 段同时取，每段失败单独重试。 */
  async view({ filename, subfolder = '', type = 'output' }, { timeoutMs = 300_000, parts = 8, firstChunk = 256 * 1024 } = {}) {
    const query = { filename, subfolder, type };
    const get = async (range) => {
      const res = await this.raw('GET', 'comfy/view', { query, headers: { accept: '*/*', ...(range ? { range: `bytes=${range[0]}-${range[1]}` } : {}) }, timeoutMs });
      if (res.status >= 400) {
        const { message } = errorMessage(res.status, res.body.toString('utf8'));
        throw new GatewayError(`下载产物失败：${message}`, { status: res.status, retryable: res.status >= 500 });
      }
      return res;
    };
    const first = await get([0, firstChunk - 1]);
    const contentType = first.headers['content-type'] || '';
    const total = Number(/\/(\d+)$/.exec(first.headers['content-range'] || '')?.[1]);
    // 不支持 Range（200 整份）或文件不比第一段大：直接用
    if (first.status !== 206 || !total || first.body.length >= total) return { buffer: first.body, type: contentType };
    const done = first.body.length;
    const rest = total - done;
    const size = Math.max(64 * 1024, Math.ceil(rest / parts));
    const ranges = [];
    for (let a = done; a < total; a += size) ranges.push([a, Math.min(total, a + size) - 1]);
    const chunks = await Promise.all(ranges.map(async ([a, b]) => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          const res = await get([a, b]);
          if (res.status !== 206 || res.body.length !== b - a + 1) throw new GatewayError(`分段长度不对（${res.status}，${res.body.length}/${b - a + 1}）`, { retryable: true });
          return res.body;
        } catch (err) {
          if (attempt >= 3 || (err.status && err.status < 500)) throw err;
          await new Promise(r => setTimeout(r, 1000 * attempt));
        }
      }
    }));
    return { buffer: Buffer.concat([first.body, ...chunks]), type: contentType };
  }
}

/** 把 ComfyUI outputs 摊平成文件引用；预览类（temp）排在正式产物后面，有正式产物时丢掉预览。 */
export function outputFiles(outputs) {
  const files = [];
  for (const [node, out] of Object.entries(outputs || {})) {
    if (!out || typeof out !== 'object') continue;
    for (const [key, list] of Object.entries(out || {})) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item.filename !== 'string') continue;
        const ext = item.filename.split('.').pop().toLowerCase();
        const media = ['png', 'jpg', 'jpeg', 'webp'].includes(ext) ? 'image' : 'other';
        if (media === 'other') continue;
        files.push({ node, filename: item.filename, subfolder: item.subfolder || '', type: item.type || 'output', media });
      }
    }
  }
  const saved = files.filter(f => f.type === 'output');
  return saved.length ? saved : files;
}

export const TERMINAL = new Set(['succeeded', 'failed', 'cancelled', 'skipped']);
