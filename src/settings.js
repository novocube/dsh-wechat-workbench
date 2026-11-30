export const ARK_BASE = 'https://ark.cn-beijing.volces.com/api/plan/v3';
export const CONFIG_KEY = 'novocube.wechat-workbench.settings.v2';
export const DEFAULT_CONFIG = Object.freeze({ protocol: 'openai', baseURL: ARK_BASE, model: 'deepseek-v4.1-flash-economy', token: '', anthropicVersion: '2023-06-01', imageBaseURL: ARK_BASE, imageModel: 'doubao-seedream-5.5', imageToken: '', imageSize: '2K', tokenSaved: false, imageTokenSaved: false });
export const STYLES = [
  { id: 'tech', label: '科技', en: 'Technology', hint: '理性清晰，突出技术价值', color: '#5366db', tint: '#eff1ff', prompt: '科技媒体风格，逻辑清晰、准确解释技术，克制的未来感' },
  { id: 'business', label: '商务', en: 'Business', hint: '专业可信，聚焦业务价值', color: '#226e89', tint: '#edf7fa', prompt: '专业商务风格，突出业务价值和可执行信息，避免夸大收益' },
  { id: 'casual', label: '轻松', en: 'Relaxed', hint: '自然亲切，读起来不费力', color: '#b66a36', tint: '#fff5e9', prompt: '轻松亲切的编辑风格，短句自然，有节奏，避免过度网络用语' },
  { id: 'official', label: '体制', en: 'Formal', hint: '稳重规范，表达严谨有序', color: '#a34e51', tint: '#fbefef', prompt: '正式规范的机关文风，层级有序，表述严谨，不虚构政策与领导讲话' },
];
export const AUDIENCES = [
  { id: 'enterprise', label: '企业', en: 'Enterprises', prompt: '企业管理者，突出业务场景、实施路径与价值' },
  { id: 'technical', label: '技术人员', en: 'Technical readers', prompt: '技术人员，保留技术细节、条件与限制' },
  { id: 'public', label: '大众读者', en: 'General readers', prompt: '大众读者，解释术语、降低理解门槛' },
  { id: 'growth', label: '引流', en: 'Lead generation', prompt: '潜在客户，清晰表达价值与原文已有的行动入口，不编造优惠、链接或联系方式' },
];
export const DEFAULT_PREFERENCES = Object.freeze({ styles: ['tech'], audiences: ['enterprise'], mode: 'ai', imageMode: 'template' });
export function normalizePreferences(value = {}) {
  const pick = (list, options) => options.filter(o => Array.isArray(list) && list.includes(o.id)).map(o => o.id);
  return { styles: pick(value.styles, STYLES), audiences: pick(value.audiences, AUDIENCES), mode: value.mode === 'local' ? 'local' : 'ai', imageMode: value.imageMode === 'ai' ? 'ai' : 'template' };
}
export function themeFor(preferences) { return STYLES.find(style => preferences?.styles?.includes(style.id)) || STYLES[0]; }
export function normalizeBase(value, protocol = 'openai') {
  let url;
  try { url = new URL(value.trim()); } catch { throw new Error('请填写完整的 HTTPS Base URL。'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Base URL 必须为 HTTPS，且不含账号、查询参数或片段。');
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (/(^|\.)volces\.com$/i.test(url.hostname) && (url.hostname !== 'ark.cn-beijing.volces.com' || url.pathname !== (protocol === 'anthropic' ? '/api/plan/v1' : '/api/plan/v3') || url.port)) throw new Error('方舟仅允许 https://ark.cn-beijing.volces.com/api/plan/v3，避免额外费用。');
  return url.href.replace(/\/$/, '');
}
export function normalizeConfig(value = {}) {
  const config = { ...DEFAULT_CONFIG };
  for (const key of Object.keys(config)) if (typeof value[key] === 'string') config[key] = value[key].trim();
  config.tokenSaved = value.tokenSaved === true;
  config.imageTokenSaved = value.imageTokenSaved === true;
  if (!['openai', 'anthropic'].includes(config.protocol)) throw new Error('请选择 OpenAI 或 Anthropic 兼容协议。');
  if (config.protocol === 'anthropic' && config.baseURL.replace(/\/+$/, '') === ARK_BASE) config.baseURL = ARK_BASE.replace('/v3', '/v1');
  if (config.protocol === 'anthropic' && config.baseURL.replace(/\/+$/, '') === ARK_BASE.replace('/v3', '')) config.baseURL += '/v1';
  config.baseURL = normalizeBase(config.baseURL, config.protocol);
  config.imageBaseURL = normalizeBase(config.imageBaseURL);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(config.anthropicVersion)) throw new Error('Anthropic 版本格式应为 YYYY-MM-DD。');
  if (!['2K', '1024x1024', '1536x1024', '1024x1536'].includes(config.imageSize)) throw new Error('请选择受支持的图片尺寸。');
  for (const field of ['token', 'imageToken']) if (/[\r\n]/.test(config[field]) || config[field].length > 8192) throw new Error('Token 格式不正确。');
  for (const field of ['model', 'imageModel']) if (config[field].length > 256) throw new Error('模型 ID 过长。');
  return config;
}
export function requireConfig(config, image = false, allowSaved = false) {
  const normalized = normalizeConfig(config);
  if (image ? !normalized.imageModel || !(normalized.imageToken || normalized.token || allowSaved && (normalized.imageTokenSaved || normalized.tokenSaved)) : !normalized.model || !(normalized.token || allowSaved && normalized.tokenSaved)) throw new Error(image ? '请在 API 配置中填写图片模型 ID 和 Token。' : '请在 API 配置中填写文字模型 ID 和 Token。');
  return normalized;
}
export function loadSettings(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(CONFIG_KEY) || '{}');
    return { config: normalizeConfig({ ...saved.config, token: '', imageToken: '', tokenSaved: false, imageTokenSaved: false }), preferences: normalizePreferences({ ...DEFAULT_PREFERENCES, ...saved.preferences, mode: 'ai' }) };
  } catch { return { config: { ...DEFAULT_CONFIG }, preferences: { ...DEFAULT_PREFERENCES } }; }
}
export function saveSettings(config, preferences, storage = globalThis.localStorage) {
  const { token: _token, imageToken: _imageToken, tokenSaved: _tokenSaved, imageTokenSaved: _imageTokenSaved, ...publicConfig } = normalizeConfig(config);
  storage?.setItem(CONFIG_KEY, JSON.stringify({ config: publicConfig, preferences: normalizePreferences(preferences) }));
}
