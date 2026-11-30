import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { request } from 'node:https';
import { Readable } from 'node:stream';
export function publicAddress(address) {
  if (isIP(address) === 4) {
    const [a,b] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 168 || b === 0) || a === 100 && b >= 64 && b <= 127 || a === 198 && (b === 18 || b === 19));
  }
  return isIP(address) === 6 && /^[23][0-9a-f]{0,3}:/i.test(address);
}
/** 公司平台域名（api / comfy-gw 等）：精确白名单，默认平台地址在本部署环境解析到集群内网地址。只匹配主机名，IP 字面量不走白名单。 */
const PLATFORM_DOMAIN = 'novocube.internal';
const isPlatformHost = host => host === PLATFORM_DOMAIN || host.endsWith(`.${PLATFORM_DOMAIN}`);
/** Resolve once, reject private addresses and pin the checked address for the TLS connection. */
export async function safeFetch(url, options = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('仅允许公开 HTTPS 地址。');
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await lookup(host, { all: true });
  if (!addresses.length || (!isPlatformHost(host) && addresses.some(x => !publicAddress(x.address)))) throw new Error('不支持内网或本地地址。');
  options.signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const req = request(parsed, {
      method: options.method || 'GET', headers: options.headers, signal: options.signal,
      lookup(_hostname, lookupOptions, callback) { const first = addresses[0]; if (lookupOptions.all) callback(null, addresses); else callback(null, first.address, first.family); },
    }, res => {
      const headers = new Headers();
      for (const [key, value] of Object.entries(res.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
      if (res.statusCode >= 300 && res.statusCode < 400) { res.destroy(); reject(new Error('不支持重定向，请粘贴最终网页地址。')); return; }
      // Ask for identity encoding. Reject compressed bodies rather than decoding unbounded data.
      if (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity') { res.destroy(); reject(new Error('不支持此网页压缩格式，请手动粘贴正文。')); return; }
      resolve(new Response([204,304].includes(res.statusCode) ? null : Readable.toWeb(res), { status: res.statusCode, headers }));
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}
