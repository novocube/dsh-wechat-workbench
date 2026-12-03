import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import YAML from 'yaml';

/**
 * W55: 解析 DSH 自身当前配置的文字模型（profile 的 cordis.yml + cordis.patch.yml，
 * 后者按 id 深合并覆盖前者），即 `agent-default-model` 指定的 provider + model。
 * 仅在 Host 端使用；token 来自 DSH 进程环境（provider.apiKeyEnv），不出 Host。
 * 无法解析时返回 null（调用方回退到用户手动配置）。
 */

function isPlain(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, patch) {
  if (!isPlain(base) || !isPlain(patch)) return patch;
  const out = { ...base };
  for (const [key, value] of Object.entries(patch)) out[key] = key in base ? deepMerge(base[key], value) : value;
  return out;
}

export function readDshModelConfig({ env = process.env, profileDir = null, readText = readFileSync } = {}) {
  const dir = profileDir || env.DSH_PROFILE_DIR || (env.DSH_HOME && env.DSH_PROFILE ? resolve(String(env.DSH_HOME), 'profiles', String(env.DSH_PROFILE)) : null);
  if (!dir) return null;
  const byId = new Map();
  for (const name of ['cordis.yml', 'cordis.patch.yml']) {
    let parsed;
    try { parsed = YAML.parse(readText(resolve(dir, name), 'utf8')); } catch { continue; }
    for (const entry of Array.isArray(parsed) ? parsed : []) {
      if (!isPlain(entry) || typeof entry.id !== 'string') continue;
      byId.set(entry.id, byId.has(entry.id) ? deepMerge(byId.get(entry.id), entry) : entry);
    }
  }
  const def = byId.get('agent-default-model')?.config;
  const providers = byId.get('llm-pi-ai')?.config?.providers;
  if (!isPlain(def) || typeof def.provider !== 'string' || typeof def.model !== 'string') return null;
  const provider = isPlain(providers) ? providers[def.provider] : null;
  // 只认 OpenAI 兼容补全接口；DSH 自己配置的地址允许内网 http（同机信任域），拒绝其它协议与带凭据/参数的 URL。
  if (!isPlain(provider) || provider.api !== 'openai-completions') return null;
  let url;
  try { url = new URL(typeof provider.baseURL === 'string' ? provider.baseURL.trim() : ''); } catch { return null; }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return null;
  const token = typeof provider.apiKeyEnv === 'string' && provider.apiKeyEnv ? env[provider.apiKeyEnv] : '';
  if (typeof token !== 'string' || !token.trim()) return null;
  return {
    protocol: 'openai',
    baseURL: url.href.replace(/\/+$/, ''),
    model: def.model,
    token: token.trim(),
    providerId: def.provider,
    providerName: typeof provider.displayName === 'string' && provider.displayName.trim() ? provider.displayName.trim() : def.provider,
  };
}

/** 可返回给客户端的公开信息（不含 token）。 */
export function publicDshModel(config) {
  return config
    ? { available: true, providerId: config.providerId, providerName: config.providerName, model: config.model, baseURL: config.baseURL }
    : { available: false };
}
