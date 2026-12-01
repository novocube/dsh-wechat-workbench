import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULT_CONFIG, DEFAULT_PREFERENCES, ARK_BASE, normalizeConfig } from '../src/settings.js';
import { articleMessages, createAI, parseArticle } from '../src/ai.js';
import { generateArticleRemote } from '../src/host-ai.js';
import { generateEditorialArticle, checkReviewedBody } from '../src/writing-skill.js';
import { packMaterialImages, normalizeMaterialImages } from '../src/material-images.js';
import { createWorkbench } from '../src/workbench.js';
import { EMPTY_INPUT, articlePictures } from '../src/draft.js';
import { serializeSavedSnapshot, restoreSavedSnapshot } from '../src/saved-drafts.js';
import { completeArticle } from '../src/export.js';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const asset=()=>({name:'素材.png',mime:'image/png',source:'upload',blob:new Blob([png],{type:'image/png'})});
const images=()=>[{id:'material-one',caption:'团队在周一测试工具',useInArticle:true,asset:asset()},{id:'material-two',caption:'仅供说明参考',useInArticle:false,asset:asset()}];
const input={...EMPTY_INPUT,body:'团队计划在 12 月 1 日测试，结果尚未确认。'};
const output={title:'团队的新工具',titleCandidates:['团队的新工具','从真实工作开始做工具','一次工具测试的安排'],author:'',summary:'团队计划测试，结果尚未确认。',body:'这次测试至关重要。团队计划在 12 月 1 日测试，结果尚未确认。',coverPrompt:'工具',illustrationPrompt:'团队'};
const config={...DEFAULT_CONFIG,token:'synthetic-editorial-token'};
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
const response=value=>json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});

test('W47: legacy saved Ark image settings keep OpenAI Images; clean install uses internal gateway',()=>{
 const legacy={protocol:'openai',baseURL:ARK_BASE,model:'deepseek-v4.1-flash-economy',imageBaseURL:ARK_BASE,imageModel:'doubao-seedream-5.0-flash',tokenSaved:true};
 const copy=structuredClone(legacy),result=normalizeConfig(legacy);assert.equal(result.imageBackend,'openai');assert.equal(result.model,legacy.model);assert.equal(result.baseURL,ARK_BASE);assert.deepEqual(legacy,copy);assert.equal(normalizeConfig().imageBackend,'comfyui');
});
test('W49: OpenAI and Anthropic use validated local image bytes only after explicit vision choice',async()=>{
 const wire=await packMaterialImages(images());
 const messages=articleMessages({input,preferences:{visualReference:true},imageMaterials:wire});assert.equal(messages[1].content[1].type,'image_url');assert.match(messages[1].content[1].image_url.url,/^data:image\/png;base64,/);assert.equal(messages[1].content.length,3);
 let request;await generateArticleRemote({config:{...config,protocol:'anthropic'},input,preferences:{visualReference:true},imageMaterials:wire},async(url,options)=>{request=JSON.parse(options.body);return json({content:[{type:'text',text:JSON.stringify(output)}]});});
 assert.equal(request.messages[0].content[1].source.media_type,'image/png');assert.equal(request.messages[0].content[1].source.data,png.toString('base64'));assert.equal(request.messages[0].content[1].source.type,'base64');
 let sent;const ai=createAI({fetcher:async(url,options)=>{sent=JSON.parse(options.body);return json(output);}});await ai.generateArticle({config,input,preferences:{visualReference:false},imageMaterials:images()});assert.equal(sent.imageMaterials[0].caption,images()[0].caption);assert.doesNotMatch(JSON.stringify(sent.imageMaterials),/base64|media|blob/);
});
test('W49: rejects invalid/duplicate media, MIME lies, and vision failure never falls back to a different model',async()=>{
 const wire=await packMaterialImages(images());assert.throws(()=>normalizeMaterialImages([...wire,wire[0]]));assert.throws(()=>normalizeMaterialImages([{...wire[0],media:{...wire[0].media,mime:'image/jpeg'}}]));assert.throws(()=>normalizeMaterialImages(Array.from({length:9},(_,i)=>({...wire[0],id:'material-'+i}))));
 let calls=0;await assert.rejects(generateArticleRemote({config,input,preferences:{visualReference:true},imageMaterials:wire},async()=>{calls++;return new Response(JSON.stringify({error:{code:'UnsupportedContent',message:'image not supported'}}),{status:400});}),/HTTP 400/);assert.equal(calls,1);
});
test('W49: source images work before generation, enter article by choice, and survive real HTML export',async()=>{
 const a=createWorkbench({renderArtwork:async()=>({...asset(),source:'template'}),readArtworkFile:async()=>asset(),generateArticle:async()=>output,config});
 await a.uploadMaterials([{}]);const id=a.getSnapshot().imageMaterials[0].id;a.editMaterial(id,{caption:'现场测试记录'});await a.generate();let s=a.getSnapshot();assert.equal(s.input.body,'');assert.equal(s.draft.author,'');assert.equal(articlePictures(s.draft).length,2);assert.equal(s.draft.extraIllustrations[0].id,'photo-'+id);assert.equal(((await completeArticle(s.draft)).html.match(/<img /g)||[]).length,3);
 a.removeMaterial(id);assert.notEqual(a.getSnapshot().inputVersion,a.getSnapshot().appliedVersion);a.setBrief('整理现场记录');await a.generate();assert.equal(a.getSnapshot().draft.extraIllustrations.length,0);
});
test('W49: input change cancels a pending source-image upload without adding late bytes',async()=>{
 let resolve;const a=createWorkbench({renderArtwork:async()=>asset(),readArtworkFile:()=>new Promise(r=>{resolve=r;})});const pending=a.uploadMaterials([{}]);a.edit('body','新素材');resolve(asset());await pending;assert.equal(a.getSnapshot().imageMaterials.length,0);assert.equal(a.getSnapshot().photoBusy,null);
});
test('W50: suggested/custom title changes update input and cover without rewriting, and cannot unlock stale content',async()=>{
 let calls=0;const covers=[];const a=createWorkbench({renderArtwork:async({title})=>{covers.push(title);return {...asset(),source:'template'};},generateArticle:async()=>{calls++;return output;},config});a.edit('body',input.body);await a.generate();const body=a.getSnapshot().draft.body;
 assert.equal(await a.applyTitle(output.titleCandidates[1]),true);assert.equal(a.getSnapshot().input.title,output.titleCandidates[1]);assert.equal(a.getSnapshot().draft.body,body);assert.equal(covers.at(-1),output.titleCandidates[1]);assert.equal(calls,1);assert.equal(a.getSnapshot().inputVersion,a.getSnapshot().appliedVersion);
 await a.applyTitle('自己写的标题');assert.equal(a.getSnapshot().draft.title,'自己写的标题');a.edit('body','新素材尚未应用');assert.equal(await a.applyTitle(output.titleCandidates[0]),false);assert.equal(a.getSnapshot().draft.title,'自己写的标题');
});
test('W50/W51: generated metadata refreshes on regeneration/refine while handwritten fields and empty author are preserved',async()=>{
 const requests=[];let round=0;const a=createWorkbench({renderArtwork:async()=>asset(),generateArticle:async request=>{requests.push(request);return {...output,title:'推荐'+(++round),summary:'摘要'+round,author:'模型虚构作者'};},config});a.edit('body',input.body);await a.generate();assert.equal(a.getSnapshot().input.summary,'摘要1');assert.equal(a.getSnapshot().draft.author,'');a.edit('body','新材料');await a.generate();assert.equal(requests[1].input.summary,'');assert.equal(a.getSnapshot().input.summary,'摘要2');await a.refine('调整措辞');assert.equal(requests[2].input.summary,'');assert.equal(a.getSnapshot().input.summary,'摘要3');
 a.edit('summary','手写摘要');await a.generate();assert.equal(a.getSnapshot().input.summary,'手写摘要');assert.equal(a.getSnapshot().draft.summary,'手写摘要');
});
test('W49/W51: source images, title candidates and metadata origin survive saved drafts; no configuration leaks',async()=>{
 const a=createWorkbench({renderArtwork:async()=>asset(),readArtworkFile:async()=>asset(),generateArticle:async()=>output,config});a.setBrief('测试主题');await a.uploadMaterials([{}]);await a.generate();const wire=await serializeSavedSnapshot(a.getSnapshot()),restored=restoreSavedSnapshot(wire,12);assert.equal(restored.imageMaterials[0].asset.blob.size,png.length);assert.equal(restored.autoMetadata.summary,true);assert.deepEqual(restored.draft.titleCandidates,output.titleCandidates);assert.doesNotMatch(JSON.stringify(wire),/synthetic-editorial-token|"config"|"token"/);
});
test('W48: packaged Chinese skill and copyright are present; second pass uses the same provider and preserves original body for review',async()=>{
 const license=await readFile(new URL('../skills/humanizer-zh/LICENSE',import.meta.url),'utf8');assert.match(license,/MIT License/);assert.match(license,/Copyright/);const requests=[];const second={...output,body:'团队计划在 12 月 1 日测试，结果尚未确认。'};
 const result=await generateEditorialArticle({config,input,preferences:DEFAULT_PREFERENCES},async(url,options)=>{requests.push({url,body:JSON.parse(options.body)});return response(requests.length===1?output:second);});assert.equal(requests.length,2);assert.equal(requests[0].url,requests[1].url);assert.match(requests[1].body.messages[0].content,/Humanizer-zh/);assert.match(requests[1].body.messages[0].content,/31/);assert.equal(result.body,second.body);assert.equal(result.writingReview.status,'applied');assert.equal(result.writingReview.beforeBody,output.body);assert.deepEqual(result.titleCandidates,output.titleCandidates);
});
test('W48: numeric/quoted/table/heading changes, network errors and over-cutting preserve the first draft honestly',async()=>{
 for(const [before,after] of [['共 12 人。','共 13 人。'],['## 标题\n正文。','## 新标题\n正文。'],['> 原话\n\n正文。','> 改写原话\n\n正文。'],['| 项 | 数 |\n| --- | --- |\n| A | 十 |','| 项 | 数 |\n| --- | --- |\n| A | 九 |'],['长内容。'.repeat(30),'短内容。']])assert.throws(()=>checkReviewedBody(before,after),/文风整理/);
 let calls=0;const result=await generateEditorialArticle({config,input,preferences:DEFAULT_PREFERENCES},async()=>response(++calls===1?output:{...output,body:'改为 13 人。'}));assert.equal(result.body,output.body);assert.equal(result.writingReview.status,'failed');assert.equal(calls,2);
 calls=0;const failure=await generateEditorialArticle({config,input,preferences:DEFAULT_PREFERENCES},async()=>{if(++calls===1)return response(output);throw Error(config.token);});assert.equal(failure.writingReview.status,'failed');assert.doesNotMatch(failure.writingReview.detail,/synthetic-editorial-token/);
});
test('W48/W50: disabled review makes a single call and title candidate validation remains compatible with old output',async()=>{
 let calls=0;const result=await generateEditorialArticle({config,input,preferences:{lessAITone:false}},async()=>{calls++;return response(output);});assert.equal(calls,1);assert.equal(result.writingReview,undefined);const {titleCandidates,...legacy}=output;assert.deepEqual(parseArticle(JSON.stringify(legacy)),legacy);assert.throws(()=>parseArticle(JSON.stringify({...output,titleCandidates:['重复','重复','重复']})),/推荐标题/);
});
