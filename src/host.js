import { safeFetch } from './network.js';
import { generateArticleRemote, generateImageRemote, testModelRemote } from './host-ai.js';
import { readSourcesRemote } from './sources.js';
import { createVault } from './vault.js';
import {createDraftStore} from './draft-store.js';
import {MAX_DRAFT_BYTES} from './saved-drafts.js';
import { generateEditorialArticle } from './writing-skill.js';
import { readDshModelConfig, publicDshModel } from './dsh-default.js';
export const inject = ['webServer', 'connection', 'credentials', 'storageDomain'];
export const API_PREFIX = '/wechat-workbench/api';
const prefix = `${API_PREFIX}/`;
const DSH_DEFAULT_TTL_MS = 60_000;
export function createHandler(ctx, fetcher = safeFetch, vault = createVault(ctx.credentials), drafts = createDraftStore(ctx.storageDomain), dshDefaultReader = () => readDshModelConfig({})) {
  const active = new Set();
  let dshCache = { at: 0, value: null };
  const dshDefault = () => {
    const now = Date.now();
    if (now - dshCache.at >= DSH_DEFAULT_TTL_MS) {
      let value = null;
      try { value = dshDefaultReader(); } catch { value = null; }
      dshCache = { at: now, value };
    }
    return dshCache.value;
  };
  return {
    async handle(req, res) {
      const reply = (status, data) => { if (res.destroyed) return; res.writeHead(status, { 'content-type': 'application/json;charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(JSON.stringify(data)); };
      let controller, effectiveConfig;
      try {
        const rejection = await ctx.connection.requestRejection({ headers: req.headers });
        if (rejection) return reply(typeof rejection === 'number' ? rejection : 403, { error: '请从已登录的 DSH 工作台使用模型服务。' });
        const route = new URL(req.url, 'http://dsh.local').pathname;
        if (route === `${prefix}dsh-default` && req.method === 'GET') return reply(200, publicDshModel(dshDefault()));
        if (route === `${prefix}settings` && req.method === 'GET') return reply(200, { config: await vault.getPublic() });
        if(route===`${prefix}drafts`&&req.method==='GET'){
          try{return reply(200,{drafts:await drafts.list()});}catch{return reply(500,{error:'草稿箱读取失败，原草稿未被改动，请检查 DSH 存储服务。'});}
        }
        if (![`${prefix}article`, `${prefix}image`, `${prefix}sources`, `${prefix}settings`, `${prefix}test`,`${prefix}drafts`].includes(route) || req.method !== 'POST') return reply(404, { error: '接口不存在。' });
        if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return reply(403, { error: '请从 DSH 内提交。' });
        if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return reply(415, { error: '需要 JSON 请求。' });
        const limit=route.endsWith('drafts')?MAX_DRAFT_BYTES+64*1024:route.endsWith('article')?24*1024**2:512*1024;
        if (Number(req.headers['content-length']) > limit) return reply(413, { error: '请求内容过大。' });
        const chunks = []; let size = 0;
        for await (const chunk of req) { size += chunk.length; if (size > limit) return reply(413, { error: '请求内容过大。' }); chunks.push(chunk); }
        let body; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reply(400, { error: '请求内容无效。' }); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { error: '请求内容无效。' });
        if(route.endsWith('drafts')){
          try{
            if(body.action==='get')return reply(200,{draft:await drafts.get(body.id)});
            if(body.action==='save')return reply(200,{draft:await drafts.save(body)});
            if(body.action==='rename')return reply(200,{draft:await drafts.rename(body)});
            if(body.action==='delete')return reply(200,await drafts.delete(body));
            return reply(400,{error:'草稿操作无效。'});
          }catch(error){return reply(400,{error:error instanceof Error&&/^草稿/.test(error.message)?error.message:'草稿操作失败，原稿已保留，请检查本机存储后重试。'});}
        }
        controller = new AbortController(); active.add(controller);
        res.once('close', () => controller.abort());
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(route.endsWith('image') ? 180000 : route.endsWith('sources') || route.endsWith('test') ? 45000 : 240000)]);
        try {
          if (route.endsWith('settings')) return reply(200, { config: await vault.save(body.config, { useTextTokenForImages: body.useTextTokenForImages === true }) });
          if (!route.endsWith('sources')) effectiveConfig = await vault.resolve(body.config);
          // W55: 用户没有配置文字 Token 时，默认走 DSH 自身配置的模型（图像默认仍走 ComfyUI 网关，不受影响）。
          if ((route.endsWith('article') || route.endsWith('test')) && !(typeof effectiveConfig.token === 'string' && effectiveConfig.token)) {
            const dsh = dshDefault();
            if (dsh) effectiveConfig = { ...effectiveConfig, protocol: 'openai', baseURL: dsh.baseURL, model: dsh.model, token: dsh.token, dshDefault: true };
          }
          if (route.endsWith('test')) return reply(200, await testModelRemote({ config: effectiveConfig, signal }, fetcher));
          const value = route.endsWith('sources') ? await readSourcesRemote({ ...body, signal }, fetcher) : route.endsWith('article') ? await generateEditorialArticle({ ...body, config: effectiveConfig, signal }, fetcher) : await generateImageRemote({ ...body, config: effectiveConfig, signal }, fetcher);
          reply(200, value);
        } catch (error) {
          // Only authored errors and bounded, sanitized provider details may be returned.
          const message = error instanceof Error && /^(请|方舟|Base URL|Anthropic|Token|模型|配图|图片|仅|服务|不支持|改稿|已保存|DSH)/.test(error.message) ? error.message : '模型调用失败，请检查配置与网络后重试。';
          const tokens = [body.config?.token, body.config?.imageToken, body.config?.imageGatewayToken, effectiveConfig?.token, effectiveConfig?.imageToken, effectiveConfig?.imageGatewayToken].filter(x => typeof x === 'string' && x);
          reply(400, { error: signal.aborted ? '请求已取消或超时，请重试。' : tokens.some(token => message.includes(token)) ? '模型调用失败，请检查配置后重试。' : message });
        }
      } catch { reply(500, { error: 'DSH 模型服务暂不可用，请稍后重试。' }); }
      finally { if (controller) active.delete(controller); }
    },
    close() { for (const controller of active) controller.abort(); active.clear(); return drafts.close(); },
  };
}
export function apply(ctx) {
  const app = createHandler(ctx);
  ctx.effect(() => {
    const unregister = ctx.webServer.register({ kind: 'prefix', path: API_PREFIX, handler: app.handle });
    return () => { unregister(); return app.close(); };
  }, 'wechat-workbench: authenticated model API');
}
