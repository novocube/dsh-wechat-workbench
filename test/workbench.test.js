import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkbench } from '../src/workbench.js';
import { EMPTY_INPUT } from '../src/draft.js';

const asset = (name, source = 'template') => ({ name, source });
const setup = (make = async ({ kind }) => asset(kind), file = async () => asset('uploaded', 'upload')) =>
  createWorkbench({ renderArtwork: make, readArtworkFile: file });

test('W01/W04: retain editor through subscriber remount; mark unpublished revisions', async () => {
  const state = setup();
  state.edit('body', '第一段\n\n第二段');
  await state.formatOriginal();
  const initial = state.getSnapshot().draft;
  const remove = state.subscribe(() => {});
  remove();
  assert.equal(state.getSnapshot().draft, initial);
  state.edit('title', '新标题');
  assert.notEqual(state.getSnapshot().inputVersion, state.getSnapshot().appliedVersion);
  assert.equal(state.getSnapshot().draft, initial);
  await state.formatOriginal();
  assert.equal(state.getSnapshot().draft.title, '新标题');
  assert.equal(state.getSnapshot().inputVersion, state.getSnapshot().appliedVersion);
  assert.ok(state.getSnapshot().draft.revision > initial.revision);
  assert.equal(state.loadExample({ ...EMPTY_INPUT, body: '示例' }), false);
});

test('W03/W04: failed picture does not block handoff, stale image cannot update new input', async () => {
  const pending = [];
  const state = setup((req) => new Promise((resolve, reject) => pending.push({ ...req, resolve, reject })));
  state.edit('body', '旧内容');
  const first = state.formatOriginal();
  await Promise.resolve();
  state.edit('body', '新内容');
  assert.ok(pending.every((item) => item.signal.aborted));
  const second = state.formatOriginal();
  await Promise.resolve();
  pending[2].resolve(asset('第二次封面'));
  pending[3].reject(Error('image failure'));
  await second;
  pending[0].resolve(asset('旧封面'));
  pending[1].resolve(asset('旧正文图'));
  await first;
  const actual = state.getSnapshot();
  assert.equal(actual.draft.body, '新内容');
  assert.equal(actual.draft.cover.name, '第二次封面');
  assert.equal(actual.draft.illustration, null);
  assert.deepEqual(actual.notices, ['illustrationFailed']);
});

test('W03/W06: replacement and removal affect only expected image and position', async () => {
  const state = setup();
  state.edit('body', '第一段\n\n第二段');
  await state.formatOriginal();
  const original = state.getSnapshot().draft;
  await state.replacePhoto('illustration', {});
  state.placeIllustration('b2');
  let draft = state.getSnapshot().draft;
  assert.equal(draft.illustration.name, 'uploaded');
  assert.equal(draft.illustrationAfter, 'b2');
  assert.equal(draft.cover, original.cover);
  assert.equal(draft.blocks, original.blocks);
  state.removeIllustration();
  state.edit('author', '运营组');
  await state.formatOriginal();
  draft = state.getSnapshot().draft;
  assert.equal(draft.illustration, null);
  assert.equal(draft.illustrationAfter, 'b2');
});

test('W04/W06: carry a unique illustration anchor and preserve an explicit end placement', async () => {
  const state = setup();
  state.edit('body', '引导\n\n插图段\n\n结尾');
  await state.formatOriginal();
  state.placeIllustration('b2');
  state.edit('body', '新引导\n\n补充段\n\n插图段\n\n结尾');
  await state.formatOriginal();
  assert.equal(state.getSnapshot().draft.illustrationAfter, 'b3');
  assert.deepEqual(state.getSnapshot().notices, []);
  state.edit('body', '新引导\n\n已改图段\n\n结尾');
  await state.formatOriginal();
  assert.equal(state.getSnapshot().draft.illustrationAfter, 'b1');
  assert.deepEqual(state.getSnapshot().notices, ['placementReset']);
  state.placeIllustration(null);
  state.edit('body', '引导\n\n追加段');
  await state.formatOriginal();
  assert.equal(state.getSnapshot().draft.illustrationAfter, null);
  assert.deepEqual(state.getSnapshot().notices, []);
});

const configured = { token: 'test-token', model: 'test-text-model', imageModel: 'test-image-model' };
const aiOutput = { title: 'AI 标题', author: 'AI 作者', summary: 'AI 摘要', body: '11 月 30 日在大会议室。\n\n## 重点\n保留事实。', coverPrompt: '协作', illustrationPrompt: '技术应用' };
const aiSetup = options => createWorkbench({ renderArtwork: async ({kind,preferences}) => ({ ...asset(kind), styles: preferences.styles }), readArtworkFile: async () => asset('upload','upload'), config: configured, ...options });

test('W10/W11: result editing updates snapshot and handoff; source and style edits invalidate it', async () => {
  const state = aiSetup({}); state.edit('body','原始素材'); await state.formatOriginal();
  const original = state.getSnapshot().draft;
  state.beginResultEdit(); state.editResult('body','手工成稿\n\n## 细节\n已核实'); state.editResult('title','手工标题');
  await state.formatOriginal(); assert.equal(state.getSnapshot().draft,original);
  await state.saveResultEdit();
  assert.equal(state.getSnapshot().draft.body,'手工成稿\n\n## 细节\n已核实');
  assert.equal(state.getSnapshot().draft.title,'手工标题');
  assert.equal(state.getSnapshot().input.body,'原始素材');
  assert.equal(state.getSnapshot().resultEdit,null);
  assert.equal(state.getSnapshot().inputVersion,state.getSnapshot().appliedVersion);
  state.setPreferences({ styles:['business'] });
  assert.notEqual(state.getSnapshot().inputVersion,state.getSnapshot().appliedVersion);
  await state.formatOriginal(); assert.deepEqual(state.getSnapshot().draft.cover.styles,['business']);
  assert.equal(state.getSnapshot().draft.body,'原始素材');
});

test('W11: consecutive revisions use the current saved article and retain history', async () => {
  const requests=[];
  const state=aiSetup({ generateArticle:async req => { requests.push(req); return { ...aiOutput, body:req.input.body+'\n\nAI 修改' }; } });
  state.edit('body','原始素材'); await state.formatOriginal();
  state.beginResultEdit(); state.editResult('body','人工确认的稿件'); await state.saveResultEdit();
  await state.refine('增加小标题'); await state.refine('精简');
  assert.equal(requests[0].input.body,'人工确认的稿件');
  assert.equal(requests[1].input.body,'人工确认的稿件\n\nAI 修改');
  assert.equal(requests[1].history[0].text,'增加小标题');
  assert.equal(state.getSnapshot().history.length,4);
});

test('W11/W14: failure, cancellation and late AI results preserve the existing article', async () => {
  let rejectRequest,resolveRequest,signal;
  const state=aiSetup({ generateArticle:req => { signal=req.signal; return new Promise((resolve,reject)=>{resolveRequest=resolve;rejectRequest=reject;}); } });
  state.edit('body','旧正文'); await state.formatOriginal(); const original=state.getSnapshot().draft;
  const failed=state.refine('修改'); rejectRequest(Error('服务失败')); await failed;
  assert.equal(state.getSnapshot().draft,original); assert.equal(state.getSnapshot().history.length,0);
  const cancelled=state.refine('修改'); state.cancel(); assert.equal(signal.aborted,true); resolveRequest(aiOutput); await cancelled;
  assert.equal(state.getSnapshot().draft,original);
  const late=state.refine('修改'); state.edit('body','新的素材'); resolveRequest(aiOutput); await late;
  assert.equal(state.getSnapshot().draft,original); assert.equal(state.getSnapshot().input.body,'新的素材');
});

test('W13: missing credentials do not send requests; failed AI artwork clearly falls back', async () => {
  let requests=0;
  const missing=createWorkbench({renderArtwork:async()=>asset('image'),config:{},preferences:{mode:'ai'},generateArticle:async()=>{requests++;return aiOutput;}});
  missing.edit('body','原文');await missing.generate();assert.equal(requests,0);assert.match(missing.getSnapshot().error,/Token/);
  const state=aiSetup({preferences:{mode:'ai',imageMode:'ai'},generateArticle:async()=>aiOutput,generateImage:async()=>{throw Error('图片服务失败');}});
  state.edit('body','原文');state.edit('title','手填标题');await state.generate();
  assert.equal(state.getSnapshot().draft.title,'手填标题');
  assert.equal(state.getSnapshot().draft.cover.source,'template');
  assert.deepEqual(state.getSnapshot().notices,['coverFallback','illustrationFallback']);
});

test('W15: topic and material reach AI separately; removing material invalidates current article', async () => {
  let sent;
  const source={url:'https://example.com/a',title:'技术资料',text:'参考材料正文'};
  const state=aiSetup({preferences:{mode:'ai'},readSources:async()=>({sources:[source]}),generateArticle:async req=>{sent=req;return aiOutput;}});
  state.setBrief('AI 如何改变客服');await state.readSources(source.url);await state.generate();
  assert.equal(sent.brief,'AI 如何改变客服');assert.deepEqual(sent.sources,[source]);
  assert.equal(sent.input.body,'AI 如何改变客服');
  state.removeSource(source.url);assert.equal(state.getSnapshot().sources.length,0);assert.notEqual(state.getSnapshot().inputVersion,state.getSnapshot().appliedVersion);
});

test('W15: editing the topic cancels a material read and discards its late response', async () => {
  let resolveRequest,signal;
  const state=aiSetup({readSources:req=>{signal=req.signal;return new Promise(resolve=>resolveRequest=resolve);}});
  const work=state.readSources('https://example.com/a');assert.equal(state.getSnapshot().sourceBusy,true);
  state.setBrief('新的主题');assert.equal(signal.aborted,true);
  resolveRequest({sources:[{url:'https://example.com/a',title:'旧来源',text:'旧资料'}]});await work;
  assert.equal(state.getSnapshot().sources.length,0);assert.equal(state.getSnapshot().sourceBusy,false);
});

test('W16: the main generation edits rough text with AI even when legacy preferences say local', async () => {
  const events = [], rough = '客服AI。知识库重复。\n落地要审核，客服AI可整理问题。';
  let sent;
  const state = createWorkbench({ config: configured, preferences: { mode: 'local', imageMode: 'ai' },
    generateArticle: async request => { events.push('edit'); sent=request; return aiOutput; },
    generateImage: async ({kind,draft}) => { events.push(kind); assert.equal(draft.body,aiOutput.body); assert.equal(draft.coverPrompt,aiOutput.coverPrompt); return asset(kind,'ai'); },
    renderArtwork: async () => { throw Error('must use configured AI image path'); },
  });
  state.setBrief('企业如何落地 AI 客服');state.edit('body',rough);await state.generate();
  assert.equal(sent.input.body,rough);assert.equal(sent.brief,'企业如何落地 AI 客服');assert.equal(sent.preferences.mode,'ai');
  assert.deepEqual(events,['edit','cover','illustration']);assert.equal(state.getSnapshot().draft.body,aiOutput.body);
  assert.notEqual(state.getSnapshot().draft.body,rough);assert.equal(state.getSnapshot().draft.generatedBy,'ai');
});

test('W16: missing Token or failed text editing never falls back to presenting rough text as a finished article', async () => {
  let textCalls=0,pictureCalls=0;
  const state=createWorkbench({config:{},generateArticle:async()=>{textCalls++;throw Error('文字服务失败');},renderArtwork:async()=>{pictureCalls++;return asset('image');}});
  state.edit('body','需要整理的零碎内容');await state.generate();assert.equal(textCalls,0);assert.equal(pictureCalls,0);assert.equal(state.getSnapshot().draft,null);
  state.saveConfig(configured);await state.formatOriginal();const original=state.getSnapshot().draft;pictureCalls=0;
  await state.generate();assert.equal(textCalls,1);assert.equal(pictureCalls,0);assert.equal(state.getSnapshot().draft,original);assert.match(state.getSnapshot().error,/文字服务失败/);
});

test('W16/W17: AI accepts a topic without pasted body; original formatting needs actual source material', async () => {
  let sent;
  const state=aiSetup({generateArticle:async request=>{sent=request;return aiOutput;}});
  state.setBrief('企业 AI 客服的落地价值');await state.formatOriginal();assert.equal(state.getSnapshot().draft,null);
  await state.generate();assert.equal(sent.brief,'企业 AI 客服的落地价值');assert.equal(state.getSnapshot().draft.generatedBy,'ai');
});

test('W17: explicit original formatting never calls text or image APIs, even when AI artwork is selected', async () => {
  let calls=0;
  const state=createWorkbench({config:{},preferences:{mode:'ai',imageMode:'ai'},generateArticle:async()=>{calls++;return aiOutput;},generateImage:async()=>{calls++;return asset('AI','ai');},renderArtwork:async({kind})=>asset(kind)});
  state.edit('body','原始片段\n\n没有改写');await state.formatOriginal();
  assert.equal(calls,0);assert.equal(state.getSnapshot().draft.body,'原始片段\n\n没有改写');
  assert.equal(state.getSnapshot().draft.cover.source,'template');assert.equal(state.getSnapshot().draft.illustration.source,'template');assert.equal(state.getSnapshot().draft.generatedBy,'local');
});

test('W24: text, uploaded artwork and position are committed together; cancelling restores all original references',async()=>{
 const state=aiSetup({});state.edit('body','首段\n\n第二段');await state.formatOriginal();const original=state.getSnapshot().draft;
 state.beginResultEdit();state.editResult('body','新的首段\n\n新的第二段');await state.replacePhoto('illustration',{});state.placeIllustration('b2');
 assert.equal(state.getSnapshot().draft,original);assert.equal(state.getSnapshot().resultEdit.illustration.source,'upload');
 state.cancelResultEdit();assert.equal(state.getSnapshot().draft,original);assert.equal(state.getSnapshot().draft.illustration,original.illustration);
 state.beginResultEdit();state.editResult('body','新的首段\n\n新的第二段');await state.replacePhoto('illustration',{});state.placeIllustration('b2');await state.saveResultEdit();
 assert.equal(state.getSnapshot().draft.body,'新的首段\n\n新的第二段');assert.equal(state.getSnapshot().draft.illustration.source,'upload');assert.equal(state.getSnapshot().draft.illustrationAfter,'b2');
});

test('W24: cancelled image processing cannot overwrite a later edit or restore a removed illustration',async()=>{
 let resolveImage,signal;
 const state=aiSetup({readArtworkFile:(_file,request)=>{signal=request.signal;return new Promise(resolve=>resolveImage=resolve);}});
 state.edit('body','文章正文');await state.formatOriginal();const original=state.getSnapshot().draft;
 state.beginResultEdit();const replacement=state.replacePhoto('illustration',{});state.cancelResultEdit();assert.equal(signal.aborted,true);
 state.beginResultEdit();state.removeIllustration();resolveImage(asset('late','upload'));await replacement;await state.saveResultEdit();
 assert.equal(state.getSnapshot().draft.illustration,null);assert.equal(state.getSnapshot().draft.cover,original.cover);assert.equal(state.getSnapshot().includeIllustration,false);
});

test('W24/W25: visual body and image removal are saved atomically; empty edits cannot be handed off',async()=>{
 const state=aiSetup({});state.edit('body','首段\n\n尾段');await state.formatOriginal();const original=state.getSnapshot().draft;
 state.beginResultEdit();state.editVisualBody({body:'',hasIllustration:false,illustrationAfter:null});await state.saveResultEdit();assert.equal(state.getSnapshot().draft,original);assert.ok(state.getSnapshot().resultEdit);
 state.editVisualBody({body:'可视编辑后的**重点**。',hasIllustration:false,illustrationAfter:null});await state.saveResultEdit();assert.equal(state.getSnapshot().draft.illustration,null);assert.equal(state.getSnapshot().draft.body,'可视编辑后的**重点**。');
});

test('W26: AI pictures are requested sequentially and fallback reasons are retained without secrets',async()=>{
 const pending=[],state=aiSetup({preferences:{imageMode:'ai'},generateImage:request=>new Promise((resolve,reject)=>pending.push({...request,resolve,reject}))});
 state.edit('body','原文');const generation=state.generate();await generation; // No text adapter: main action must not start pictures.
 assert.equal(pending.length,0);
 const configuredState=aiSetup({preferences:{imageMode:'ai'},generateArticle:async()=>aiOutput,generateImage:request=>new Promise((resolve,reject)=>pending.push({...request,resolve,reject}))});
 configuredState.edit('body','原文');const work=configuredState.generate();await Promise.resolve();await Promise.resolve();assert.equal(pending.length,1);assert.equal(pending[0].kind,'cover');
 pending[0].resolve(asset('ai-cover','ai'));for(let i=0;i<8&&pending.length<2;i++)await Promise.resolve();assert.equal(pending[1].kind,'illustration');pending[1].reject(Error('HTTP 429 rate limit test-token'));await work;
 const snapshot=configuredState.getSnapshot();assert.equal(snapshot.draft.cover.source,'ai');assert.equal(snapshot.draft.illustration.source,'template');assert.match(snapshot.artworkErrors.illustration,/HTTP 429/);assert.doesNotMatch(snapshot.artworkErrors.illustration,/test-token/);
});
