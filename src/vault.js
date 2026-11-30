import { DEFAULT_CONFIG, normalizeConfig } from './settings.js';

export const CREDENTIAL_RECORD = 'wechat-workbench/api-settings';
function recordConfig(record) {
  if (record === undefined) return null;
  if (record.kind !== 'grant' || record.payload?.schemaVersion !== 1 || !record.payload.config || typeof record.payload.config !== 'object') throw new Error('已保存的 API 配置无法读取，原配置未被改动。');
  return normalizeConfig(record.payload.config);
}
export function publicConfig(config) {
  return { ...config, token: '', imageToken: '', imageGatewayToken: '', tokenSaved: Boolean(config.token), imageTokenSaved: Boolean(config.imageToken), imageGatewayTokenSaved: Boolean(config.imageGatewayToken) };
}
/** This record belongs to the Host credential provider, outside the installed package. */
export function createVault(credentials) {
  const provider = () => {
    if (!credentials?.readRecord || !credentials?.modifyRecord) throw new Error('DSH 凭据存储不可用，API 配置尚未保存。');
    return credentials;
  };
  const read = async () => recordConfig(await provider().readRecord(CREDENTIAL_RECORD));
  return {
    async getPublic() { return publicConfig(await read() || { ...DEFAULT_CONFIG }); },
    async save(value, { useTextTokenForImages = false } = {}) {
      if (!value || typeof value !== 'object' || ['protocol','baseURL','model','imageBackend','imageGateway','imageGatewayToken','imageGatewayCaPath','imageEngine','imageAspect','imageBaseURL','imageModel'].some(key => typeof value[key] !== 'string')) throw new Error('API 配置不完整，已有 Token 未被改动。');
      const incoming = normalizeConfig(value);
      const saved = await provider().modifyRecord(CREDENTIAL_RECORD, async current => {
        const previous = recordConfig(current) || { ...DEFAULT_CONFIG };
        const config = normalizeConfig({ ...incoming, token: incoming.token || previous.token, imageToken: useTextTokenForImages ? '' : incoming.imageToken || previous.imageToken, imageGatewayToken: incoming.imageGatewayToken || previous.imageGatewayToken, tokenSaved: false, imageTokenSaved: false });
        return { kind: 'grant', payload: { schemaVersion: 1, config } };
      });
      return publicConfig(recordConfig(saved));
    },
    async resolve(value = {}) {
      const previous = await read() || { ...DEFAULT_CONFIG };
      // Presence flags from a browser are never proof of a credential.
      return normalizeConfig({ ...previous, ...value, token: typeof value.token === 'string' && value.token.trim() || previous.token, imageToken: typeof value.imageToken === 'string' && value.imageToken.trim() || previous.imageToken, imageGatewayToken: typeof value.imageGatewayToken === 'string' && value.imageGatewayToken.trim() || previous.imageGatewayToken, tokenSaved: false, imageTokenSaved: false });
    },
  };
}
