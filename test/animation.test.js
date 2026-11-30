import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_HEADER_LINES,HEADER_TIMELINE,ANIMATION_MARKER,normalizeHeaderLines,animationInstruction} from '../src/animation.js';
import {createWorkbench} from '../src/workbench.js';
import {createDraft,clipboardPayload,htmlDocument} from '../src/draft.js';
import {parseArticle} from '../src/ai.js';
const input={title:'主题',summary:'',author:'编辑',body:'事实正文\n\n第二段。'};
const output={...input,coverPrompt:'封面',illustrationPrompt:'插图'};
const request=DEFAULT_HEADER_LINES.join('\n')+'\n我想要在公众号标题作者下面，有一个轮播的效果，轮播上面这两句话，这两句话是白底，黑蓝色的字';
const setup=options=>createWorkbench({renderArtwork:async({kind})=>({source:'template',name:kind}),...options});
const seed=async actions=>{for(const[key,value]of Object.entries(input))actions.edit(key,value);await actions.formatOriginal();};

test('W28/W29: exact user request and follow-up correction resolve to the same two lines; ordinary prose does not execute',()=>{
 assert.deepEqual(animationInstruction(request).lines,DEFAULT_HEADER_LINES);
 assert.deepEqual(animationInstruction('不对，我要的是一个动图的效果，两句话轮播，上面那句话滚上去以后，下面这句话滚上来',{history:[{role:'user',text:request}]}).lines,DEFAULT_HEADER_LINES);
 assert.equal(animationInstruction('请把正文中轮播技术的原理解释清楚'),null);
 assert.equal(animationInstruction('只润色正文，保持标题、作者和已有轮播动图。',{draft:{headerAnimation:{lines:DEFAULT_HEADER_LINES}}}),null);
 assert.equal(animationInstruction('不要动图，只改文字'),null);
 assert.deepEqual(animationInstruction('删除标题下方轮播动图'),{remove:true});
 assert.equal(animationInstruction('我要在标题下面添加两句话的动图').lines,null);
 assert.equal(animationInstruction('我要在标题下面添加两句话的动图',{history:[{role:'user',text:'请缩短第一段；保留公司名称'}]}).lines,null);
 assert.throws(()=>normalizeHeaderLines(['一句']),/两句话/);assert.throws(()=>normalizeHeaderLines(['第一句','x'.repeat(65)]),/64/);
 assert.equal(HEADER_TIMELINE.length,22);assert.equal(HEADER_TIMELINE.reduce((ms,frame)=>ms+frame.delay,0),4800);
});

test('W29/W30: validated media output is separate from body; clipboard and HTML put GIF marker first',()=>{
 const parsed=parseArticle(JSON.stringify({...output,headerAnimation:{lines:DEFAULT_HEADER_LINES,html:'<script/>'}}));assert.deepEqual(parsed.headerAnimation,{lines:DEFAULT_HEADER_LINES});
 assert.throws(()=>parseArticle(JSON.stringify({...output,headerAnimation:{lines:['only one']}})),/两句话/);
 const draft={...createDraft(input,1),headerAnimation:{lines:DEFAULT_HEADER_LINES},illustration:{}};
 const clip=clipboardPayload(draft);assert.ok(clip.text.startsWith(ANIMATION_MARKER));assert.ok(clip.html.indexOf(ANIMATION_MARKER)<clip.html.indexOf('事实正文'));assert.match(htmlDocument(draft),/标题下方轮播动图/);
 assert.doesNotMatch(clipboardPayload({...draft,headerAnimation:null}).text,/轮播动图/);
});

test('W28/W29: animation request generates an artifact without text or image API calls and removes explicit old notes only',async()=>{
 let articleCalls=0,release;const asset={source:'animation',lines:DEFAULT_HEADER_LINES,name:'carousel.gif'};
 const actions=setup({generateArticle:async()=>{articleCalls++;return output;},renderAnimation:({lines,onProgress})=>{assert.deepEqual(lines,DEFAULT_HEADER_LINES);onProgress({completed:3,total:22});return new Promise(resolve=>{release=()=>resolve(asset);});}});
 await seed(actions);actions.beginResultEdit();actions.editResult('body',input.body+'\n\n> **标题下方动图轮播位**\n> 动效说明：上下轮播\n> 第1帧：文案\n> 第2帧：文案');await actions.saveResultEdit();
 const previous=actions.getSnapshot().draft,pending=actions.refine(request);assert.equal(actions.getSnapshot().busy,true);assert.equal(actions.getSnapshot().progress.stage,'animation');assert.equal(actions.getSnapshot().progress.detail.completed,3);assert.equal(actions.getSnapshot().draft,previous);
 release();await pending;const s=actions.getSnapshot();assert.equal(articleCalls,0);assert.equal(s.draft.headerAnimation,asset);assert.equal(s.draft.body,input.body);assert.equal(s.draft.cover,previous.cover);assert.equal(s.draft.illustration,previous.illustration);assert.equal(s.history.at(-1).kind,'animation');assert.match(s.history.at(-1).text,/GIF/);
 actions.beginResultEdit();actions.removeAnimation();actions.cancelResultEdit();assert.equal(actions.getSnapshot().draft.headerAnimation,asset);
 await actions.refine('移除标题下方轮播动图');assert.equal(actions.getSnapshot().draft.headerAnimation,null);
});

test('W27/W28: cancel discards a late GIF and keeps the original draft',async()=>{
 let finish;const actions=setup({renderAnimation:()=>new Promise(resolve=>{finish=resolve;})});await seed(actions);const previous=actions.getSnapshot().draft;
 const pending=actions.applyAnimation(DEFAULT_HEADER_LINES);actions.cancel();finish({name:'late.gif'});await pending;assert.equal(actions.getSnapshot().draft,previous);assert.equal(actions.getSnapshot().busy,false);
});

test('W27: real progress waits for article before advancing and steps through each AI image',async()=>{
 let articleDone,coverDone,illustrationDone;
 const actions=setup({config:{token:'fake-test-token'},preferences:{imageMode:'ai'},generateArticle:()=>new Promise(resolve=>{articleDone=()=>resolve(output);}),generateImage:({kind})=>new Promise(resolve=>{if(kind==='cover')coverDone=()=>resolve({name:'cover'});else illustrationDone=()=>resolve({name:'illustration'});})});
 actions.edit('body',input.body);const pending=actions.generate();assert.equal(actions.getSnapshot().progress.stage,'review');assert.equal(actions.getSnapshot().progress.completed.length,0);
 articleDone();for(let i=0;i<10&&!coverDone;i++)await Promise.resolve();assert.equal(actions.getSnapshot().progress.stage,'cover');assert.ok(actions.getSnapshot().progress.completed.includes('review'));assert.equal(illustrationDone,undefined);
 coverDone();for(let i=0;i<10&&!illustrationDone;i++)await Promise.resolve();assert.equal(actions.getSnapshot().progress.stage,'illustration');illustrationDone();await pending;assert.equal(actions.getSnapshot().progress.stage,'done');assert.equal(actions.getSnapshot().busy,false);
});

test('W29: missing lines requests inputs without false completion or changes to article',async()=>{
 const actions=setup();await seed(actions);const original=actions.getSnapshot().draft;
 await actions.refine('我要在标题下方添加两句话轮播的动图');assert.equal(actions.getSnapshot().draft,original);assert.equal(actions.getSnapshot().animationRequested,true);assert.equal(actions.getSnapshot().feedback.key,'animationNeedsLines');assert.match(actions.getSnapshot().history.at(-1).text,/填写至少两句话/);
});
