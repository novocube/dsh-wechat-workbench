import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { ARK_BASE, NOVOCUBE_API_BASE, DEFAULT_CONFIG, DEFAULT_PREFERENCES, normalizeConfig, normalizeBase, saveSettings, loadSettings, CONFIG_KEY } from '../src/settings.js';
import { articleMessages, parseArticle, createAI, imagePrompt } from '../src/ai.js';
import { generateArticleRemote, generateImageRemote, readLimited } from '../src/host-ai.js';
import { createHandler } from '../src/host.js';
import { publicAddress, safeFetch } from '../src/network.js';
import { createDraft, EMPTY_INPUT, renderBody } from '../src/draft.js';

const config = { ...DEFAULT_CONFIG, token: 'test-secret-never-persist' };
const openAI = { ...config, imageBackend: 'openai' };
const output = { title: '新稿', author: '', summary: '摘要', body: '11 月 30 日在大会议室。\n\n## 实施价值\n保留事实。', coverPrompt: '科技与协作', illustrationPrompt: '产品应用场景' };
const input = { ...EMPTY_INPUT, body: '11 月 30 日在大会议室。' };
const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });

test('W12/W13: platform defaults, Ark Plan presets, protocol paths and no paid fallback', () => {
  assert.equal(DEFAULT_CONFIG.baseURL, NOVOCUBE_API_BASE);
  assert.equal(DEFAULT_CONFIG.model, 'qwen3.8-27b');
  assert.equal(DEFAULT_CONFIG.imageBaseURL, ARK_BASE);
  assert.equal(DEFAULT_CONFIG.imageModel, 'doubao-seedream-5.5');
  assert.equal(normalizeBase(ARK_BASE+'/'), ARK_BASE);
  assert.equal(normalizeBase(NOVOCUBE_API_BASE+'/'), NOVOCUBE_API_BASE);
  assert.equal(normalizeConfig({ protocol: 'anthropic' }).baseURL, NOVOCUBE_API_BASE);
  assert.equal(normalizeConfig({ protocol: 'anthropic', baseURL: ARK_BASE }).baseURL, ARK_BASE.replace('/v3','/v1'));
  for (const url of ['https://ark.cn-beijing.volces.com/api/v3', 'https://ark.cn-beijing.volces.com/api/plan/v3/../v2', 'https://ark.cn-beijing.volces.com:8443/api/plan/v3', 'https://other.volces.com/api/plan/v3', 'http://example.com/v1', 'https://user:pass@example.com/v1', 'https://example.com/v1?token=x']) assert.throws(() => normalizeBase(url));
});

test('W13: storage only contains allowlisted public settings; refresh clears Tokens', () => {
  const map = new Map(), storage = { setItem: (k,v) => map.set(k,v), getItem: k => map.get(k) };
  saveSettings({ ...config, imageToken: 'image-secret', unexpected: 'sensitive' }, DEFAULT_PREFERENCES, storage);
  const raw = map.get(CONFIG_KEY);
  assert.doesNotMatch(raw, /test-secret|image-secret|sensitive|"token"|"imageToken"/);
  assert.equal(loadSettings(storage).config.token, '');
  map.set(CONFIG_KEY, JSON.stringify({ config: { ...config, imageToken: 'legacy-secret' } }));
  assert.equal(loadSettings(storage).config.imageToken, '');
});

test('W10/W15: prompt separates the topic, source material, original article and revision', () => {
  const messages = articleMessages({ input, preferences: { styles: ['tech','official'], audiences: ['technical','growth'] }, brief: 'AI 客服的落地价值', sources: [{ url: 'https://example.com/a', title: '资料', text: '产品材料' }], instruction: '精简', history: [{ role: 'user', text: '上一轮指令' }] });
  const request = JSON.parse(messages[1].content);
  assert.match(request.styles, /科技.*正式/);
  assert.match(request.audiences, /技术人员.*潜在客户/);
  assert.equal(request.topicAndBrief, 'AI 客服的落地价值');
  assert.equal(request.referenceMaterials[0].text, '产品材料');
  assert.match(request.materialUsage, /筛选、整理/);
  assert.doesNotMatch(JSON.stringify(messages), /test-secret/);
  assert.match(imagePrompt({ kind: 'cover', draft: output, preferences: DEFAULT_PREFERENCES }), /科技与协作/);
});

test('W12/W14: OpenAI adapter sends Bearer and parses structured output without forcing unsupported options', async () => {
  let request;
  const result = await generateArticleRemote({ config, input, preferences: DEFAULT_PREFERENCES }, async (url, options) => { request = { url, ...options }; return json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(output) } }] }); });
  assert.deepEqual(result, output);
  assert.equal(request.url, NOVOCUBE_API_BASE+'/chat/completions');
  assert.equal(request.headers.Authorization, 'Bearer '+config.token);
  assert.equal(request.redirect, 'error');
  assert.equal(JSON.parse(request.body).response_format, undefined);
});

test('W12/W14: Anthropic adapter keeps system separate and reads text blocks', async () => {
  let request;
  await generateArticleRemote({ config: { ...config, protocol: 'anthropic', baseURL: ARK_BASE }, input }, async (url, options) => { request = { url, ...options }; return json({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(output) }] }); });
  assert.equal(request.url, 'https://ark.cn-beijing.volces.com/api/plan/v1/messages');
  assert.equal(request.headers['x-api-key'], config.token);
  assert.equal(request.headers['anthropic-version'], '2023-06-01');
  const sent = JSON.parse(request.body);
  assert.ok(sent.system); assert.equal(sent.messages[0].role, 'user');
});

test('W14: invalid JSON, empty body, missing fields, excessive lengths and truncation reject', async () => {
  for (const bad of ['not json', JSON.stringify({ ...output, body: '' }), JSON.stringify({ ...output, author: undefined }), JSON.stringify({ ...output, body: 'x'.repeat(80001) })]) assert.throws(() => parseArticle(bad));
  await assert.rejects(generateArticleRemote({ config, input }, async () => json({ choices: [{ finish_reason: 'length', message: { content: JSON.stringify(output) } }] })), /截断/);
  const draft = createDraft(parseArticle(JSON.stringify({ ...output, body: '<script>alert(1)</script>\n\n## 技术' })), 1);
  assert.doesNotMatch(renderBody(draft), /<script>/);
});

test('W13: provider error bodies are never reflected and redirects cannot trigger retries', async () => {
  let calls = 0;
  await assert.rejects(generateArticleRemote({ config, input }, async () => { calls++; return new Response(config.token, { status: 401 }); }), error => /HTTP 401/.test(error.message) && !error.message.includes(config.token));
  assert.equal(calls, 1);
});

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
test('W12/W14: OpenAI images accept base64 and HTTPS URLs, using no Token on image download', async () => {
  const b64 = await generateImageRemote({ config: openAI, prompt: '插图' }, async () => json({ data: [{ b64_json: png.toString('base64') }] }));
  assert.equal(b64.mime, 'image/png');
  let calls = 0;
  await generateImageRemote({ config: openAI, prompt: '插图' }, async (url, options) => {
    if (++calls === 1) { assert.match(url, /\/api\/plan\/v3\/images\/generations$/); assert.equal(JSON.parse(options.body).output_format,'jpeg'); return json({ data: [{ url: 'https://images.example.com/a.png' }] }); }
    assert.equal(options.headers, undefined); assert.equal(options.credentials, 'omit'); assert.equal(options.redirect, 'error'); return new Response(png);
  });
  await assert.rejects(generateImageRemote({ config: openAI, prompt: '插图' }, async () => json({ data: [{ url: 'http://127.0.0.1/a' }] })), /HTTPS/);
  await assert.rejects(generateImageRemote({ config: openAI, prompt: '插图' }, async () => json({ data: [{ b64_json: Buffer.from('<svg/>').toString('base64') }] })));
});

test('W14/W15: size caps abort streaming responses; internal addresses are rejected', async () => {
  await assert.rejects(readLimited(new Response('x'.repeat(20)), 10), /上限/);
  for (const address of ['127.0.0.1','10.0.0.1','169.254.1.1','172.16.0.1','192.168.0.2','100.64.0.2','::1','::ffff:127.0.0.1','fc00::1','fe80::1']) assert.equal(publicAddress(address), false, address);
  assert.equal(publicAddress('8.8.8.8'), true);
  assert.equal(publicAddress('2606:4700:4700::1111'), true);
});

test('W46: platform domain allowlist opens the default platform address, IP literals stay rejected', async () => {
  // 平台域名通过地址检查（端口 1 必拒，验证拒绝原因不是内网守卫）
  await assert.rejects(safeFetch('https://api.novocube.internal:1/ping'), err => !/内网/.test(err.message));
  // IP 字面量不走白名单
  await assert.rejects(safeFetch('https://192.168.3.119:1/'), /内网/);
  await assert.rejects(safeFetch('https://127.0.0.1/'), /内网/);
  // 仅 HTTPS、禁 userinfo 规则不变
  await assert.rejects(safeFetch('http://api.novocube.internal/'), /HTTPS/);
  await assert.rejects(safeFetch('https://user@api.novocube.internal/'), /HTTPS/);
});

test('W12/W13: authenticated Host routes reject unauthorized and cross-site requests', async t => {
  let authorized = false, calls = 0;
  const app = createHandler({ credentials: { readRecord: async () => undefined, modifyRecord: async () => undefined }, connection: { requestRejection: () => authorized ? null : 401 } }, async () => { calls++; return json({ choices: [{ message: { content: JSON.stringify(output) } }] }); });
  const server = createServer(app.handle); await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => { app.close(); server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}/wechat-workbench/api/article`;
  const request = headers => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ config, input }) });
  assert.equal((await request()).status, 401); assert.equal(calls,0);
  authorized = true;
  assert.equal((await request({ 'sec-fetch-site':'cross-site' })).status,403); assert.equal(calls,0);
  const result = await request({ 'sec-fetch-site':'same-origin' }); assert.equal(result.status,200); assert.deepEqual(await result.json(),output);
  assert.equal(result.headers.get('cache-control'),'no-store');
});

test('W13: browser API sends config only to same-origin DSH and validates output', async () => {
  let route;
  const ai = createAI({ fetcher: async (url, options) => { route=url; assert.equal(options.headers['content-type'],'application/json'); return json(output); } });
  assert.deepEqual(await ai.generateArticle({ config, input }),output);
  assert.equal(route,'/wechat-workbench/api/article');
});

test('W16: editorial contract reviews drafts, structures the article and grounds artwork in the edited result', () => {
  const messages=articleMessages({input:{...input,body:'客服AI。重复的笔记。\n信息未排序。'},brief:'企业 AI 客服的落地价值',preferences:DEFAULT_PREFERENCES});
  assert.match(messages[0].content,/先检查正文/);assert.match(messages[0].content,/合并重复信息，重组叙述顺序，修正语病/);
  assert.match(messages[0].content,/开头、逻辑展开、自然结尾/);assert.match(messages[0].content,/信息缺失或矛盾时不擅自补写具体事实/);
  assert.match(messages[0].content,/对应整理后的成稿/);assert.match(JSON.parse(messages[1].content).task,/先检查正文草稿与零散素材/);
});

test('W16: saved local preferences cannot make the refreshed primary workflow skip editing', () => {
  const storage={getItem:()=>JSON.stringify({config:{},preferences:{mode:'local',styles:['business'],audiences:['technical']}})};
  const loaded=loadSettings(storage);assert.equal(loaded.preferences.mode,'ai');assert.deepEqual(loaded.preferences.styles,['business']);assert.deepEqual(loaded.preferences.audiences,['technical']);
});

test('W22: model connection test performs one text request and returns metadata without provider content',async()=>{
 const {testModelRemote}=await import('../src/host-ai.js');let calls=0;
 const result=await testModelRemote({config},async(url,options)=>{calls++;assert.equal(url,NOVOCUBE_API_BASE+'/chat/completions');assert.equal(JSON.parse(options.body).stream,false);return json({choices:[{message:{content:'OK '+config.token}}]});},()=>({version:async()=>({instances:['a']})}));
 assert.equal(calls,1);assert.equal(result.connected,true);assert.equal(result.model,config.model);assert.doesNotMatch(JSON.stringify(result),/test-secret/);
 await assert.rejects(testModelRemote({config},async()=>json({choices:[{message:{content:''}}]}),()=>({version:async()=>({instances:[]})})),/没有返回文字/);
});

test('W26: provider error code and useful reason are returned with Tokens redacted before truncation',async()=>{
 await assert.rejects(generateArticleRemote({config,input},async()=>new Response(JSON.stringify({error:{code:'InvalidApiKey',message:'x'.repeat(310)+config.token+' is invalid'}}),{status:401})),error=>/HTTP 401/.test(error.message)&&/InvalidApiKey/.test(error.message)&&!error.message.includes(config.token)&&!error.message.includes(config.token.slice(0,8)));
});
