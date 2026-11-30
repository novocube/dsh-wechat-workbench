import {test} from 'node:test';import assert from 'node:assert/strict';import{createServer}from'node:http';import{existsSync,mkdtempSync,rmSync}from'node:fs';import{tmpdir}from'node:os';import{join}from'node:path';import{spawnSync}from'node:child_process';import{fileURLToPath}from'node:url';
import{createWorkbench}from'../src/workbench.js';import{createDraft,EMPTY_INPUT}from'../src/draft.js';import{serializeSavedSnapshot,restoreSavedSnapshot,normalizeSavedSnapshot,MAX_DRAFTS}from'../src/saved-drafts.js';import{createDraftStore,DRAFT_DOMAIN}from'../src/draft-store.js';import{createHandler}from'../src/host.js';import{DEFAULT_HEADER_LINES}from'../src/animation.js';import{completeArticle,completeDocument}from'../src/export.js';import{copyRich}from'../src/clipboard.js';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAAAAAAALAAAAAABAAEAAAIBRAA7','base64');
const asset=(source='template')=>({source,name:'photo.png',mime:'image/png',blob:new Blob([png],{type:'image/png'})});
const input={...EMPTY_INPUT,title:'本地草稿标题',author:'测试作者',summary:'测试摘要',body:'第一段事实\n\n第二段。'};
const make=()=>createWorkbench({renderArtwork:async()=>asset(),renderAnimation:async()=>({source:'animation',name:'动画.gif',blob:new Blob([gif],{type:'image/gif'}),lines:DEFAULT_HEADER_LINES})});
async function snapshot(){const a=make();for(const[key,value]of Object.entries(input))a.edit(key,value);await a.formatOriginal();await a.applyAnimation(DEFAULT_HEADER_LINES);return serializeSavedSnapshot({...a.getSnapshot(),config:{token:'never-save-secret',imageToken:'never-save-image-secret'},arbitrarySecret:'never-save-extra'});}
function memory(){const rows=new Map();let fail=false;return{rows,setFail:value=>{fail=value;},facility:{open:async()=>({table:()=>({get:id=>rows.get(id),entries:()=>rows.entries(),get size(){return rows.size;},async put(id,value){if(fail)throw Error('disk');rows.set(id,structuredClone(DRAFT_DOMAIN.tables.drafts.valueSchema.parse(value)));},async delete(id){return rows.delete(id);}}),close:async()=>{}})}};}

test('W31/W32: snapshot restores actual media/GIF and stale state, with no API config or secrets',async()=>{
 const wire=await snapshot(),json=JSON.stringify(wire);assert.doesNotMatch(json,/never-save|"config"|"token"|blob:/);assert.equal(wire.draftCurrent,true);assert.equal(wire.draft.headerAnimation.mime,'image/gif');
 const restored=restoreSavedSnapshot(wire,17);assert.equal(restored.draft.revision,17);assert.equal(restored.draft.author,'测试作者');assert.equal(restored.draft.cover.blob.size,png.length);assert.equal(restored.draft.headerAnimation.blob.size,gif.length);assert.deepEqual(restored.draft.headerAnimation.lines,DEFAULT_HEADER_LINES);assert.equal(restored.draft.illustrationAfter,'b1');
 assert.throws(()=>normalizeSavedSnapshot({...wire,draft:{...wire.draft,cover:{base64:Buffer.from('<svg onload=bad()/>').toString('base64')}}}),/图片/);
 assert.throws(()=>normalizeSavedSnapshot({...wire,sources:[{url:'javascript:bad()',text:'',title:''}]}),/HTTPS/);
});

test('W31/W33/W34: durable store reopen, rename, failed write, version conflict and count limit preserve old records',async()=>{
 const m=memory(),store=createDraftStore(m.facility),wire=await snapshot();const entry=await store.save({name:'首稿',snapshot:wire});
 const renamed=await store.rename({id:entry.id,name:'改名',expectedRevision:entry.revision});assert.equal(renamed.revision,2);
 await assert.rejects(store.save({id:entry.id,name:'过时',expectedRevision:1,snapshot:wire}),/其他窗口更新/);
 m.setFail(true);await assert.rejects(store.save({id:entry.id,name:'写入失败',expectedRevision:2,snapshot:wire}));assert.equal((await store.get(entry.id)).name,'改名');m.setFail(false);await store.close();
 const reopened=createDraftStore(m.facility);assert.equal((await reopened.list())[0].name,'改名');assert.equal((await reopened.get(entry.id)).snapshot.draft.headerAnimation.base64,wire.draft.headerAnimation.base64);
 const raw=m.rows.get(entry.id);for(let i=1;i<MAX_DRAFTS;i++)m.rows.set('quota-'+i,raw);await assert.rejects(reopened.save({name:'超限',snapshot:wire}),/50 份/);m.rows.clear();m.rows.set(entry.id,raw);await reopened.delete({id:entry.id,expectedRevision:2});assert.equal((await reopened.list()).length,0);await reopened.close();
});

test('W33: save in progress does not mark newer edits saved; load protects unsaved/stale content and preserves config',async()=>{
 const m=memory(),store=createDraftStore(m.facility);let release;
 const storage={list:()=>store.list(),get:id=>store.get(id),save:value=>new Promise(resolve=>{release=async()=>resolve(await store.save(value));})};
 const a=createWorkbench({renderArtwork:async()=>asset(),draftStorage:storage,config:{token:'current-only'}});a.edit('body','未排版素材');const pending=a.saveDraft();for(let i=0;i<5&&!release;i++)await Promise.resolve();a.edit('body','保存期间新增内容');await release();await pending;assert.equal(a.hasUnsavedWork(),true);assert.equal(a.getSnapshot().savedDraftRevision,1);
 const id=a.getSnapshot().savedDraftId;assert.equal(await a.openDraft(id),false);assert.equal(a.getSnapshot().input.body,'保存期间新增内容');assert.equal(await a.openDraft(id,{discardChanges:true}),true);assert.equal(a.getSnapshot().input.body,'未排版素材');assert.equal(a.getSnapshot().draft,null);assert.equal(a.getSnapshot().config.token,'current-only');assert.equal(a.hasUnsavedWork(),false);
 const wire=await snapshot(),entry=await store.save({name:'旧稿与新素材',snapshot:{...wire,draftCurrent:false,input:{...wire.input,body:'修改过的左侧素材'}}});await a.openDraft(entry.id);assert.notEqual(a.getSnapshot().inputVersion,a.getSnapshot().appliedVersion);assert.equal(a.getSnapshot().draft.body,wire.draft.body);await store.close();
});

test('W32: actual Host draft route rejects unauthorized/cross-site writes and does not access credentials',async t=>{
 const m=memory(),store=createDraftStore(m.facility);let authorized=false;const app=createHandler({connection:{requestRejection:()=>authorized?null:401}},()=>{throw Error('No network');},{getPublic(){throw Error('No credentials');}},store);
 const server=createServer(app.handle);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(async()=>{server.closeAllConnections();server.close();await app.close();});const url=`http://127.0.0.1:${server.address().port}/wechat-workbench/api/drafts`;
 assert.equal((await fetch(url)).status,401);authorized=true;assert.equal((await fetch(url,{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'cross-site'},body:'{}'})).status,403);
 const result=await fetch(url,{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'same-origin'},body:JSON.stringify({action:'save',name:'接口稿',snapshot:await snapshot()})});assert.equal(result.status,200);assert.equal((await result.json()).draft.name,'接口稿');assert.equal((await(await fetch(url)).json()).drafts.length,1);
});

test('W35/W36: complete HTML and clipboard include title/author, embedded PNG/GIF, correct position and escaped user text',async()=>{
 const wire=await snapshot(),draft=restoreSavedSnapshot(wire,1).draft,payload=await completeArticle(draft),html=await completeDocument(draft);
 assert.match(payload.html,/<h1[^>]*>本地草稿标题<\/h1>/);assert.match(payload.html,/测试作者/);assert.equal((payload.html.match(/<img /g)||[]).length,3);assert.match(payload.html,/第一段事实.*data:image\/png;base64,.*第二段/);assert.match(payload.html,/<\/header><img src="data:image\/gif/);assert.doesNotMatch(payload.html,/在此插入|blob:|https:/);
 assert.match(html,/一键复制完整图文/);assert.match(html,/script-src 'sha256-/);assert.doesNotMatch(html,/token|api-settings|API 配置/);
 const malicious=await completeDocument({...draft,title:'</title><script>bad()</script>',author:'<img onerror=bad()>',body:'<script>bad()</script>',blocks:createDraft({...input,body:'<script>bad()</script>'},1).blocks});assert.equal((malicious.match(/<script>/g)||[]).length,1);assert.match(malicious,/&lt;script&gt;bad\(\)&lt;\/script&gt;/);
 let written;class Item{constructor(data){this.data=data;}}await copyRich(Promise.resolve(payload),{write:async values=>{written=values;}},Item);assert.match(await(await written[0].data['text/html']).text(),/data:image\/gif;base64/);
});

const electron='/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness';
test('W31/W32: real native DSH domain/JSON backend survives close and reopen on disk',{skip:!existsSync(electron)},()=>{
 const root=mkdtempSync(join(tmpdir(),'wechat-drafts-')),core='/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai',module=fileURLToPath(new URL('../src/draft-store.js',import.meta.url));
 const code=`(async()=>{const assert=require('node:assert/strict');const {JsonStorageBackend}=require(${JSON.stringify(core+'/dsh-storage-json')});const {DomainFacility}=require(${JSON.stringify(core+'/dsh-storage-domain')});const {createDraftStore}=require(${JSON.stringify(module)});const backend=new JsonStorageBackend(${JSON.stringify(root)});const facility=new DomainFacility({storage:{backend:{get:()=>backend}},emit(){}},{backend:'json'});let store=createDraftStore(facility);const snapshot={schemaVersion:1,input:{title:'真实存储',author:'作者',summary:'',body:'事实正文'},brief:'',sources:[],preferences:{},draft:null,draftCurrent:false,includeIllustration:true,variant:0,history:[]};const entry=await store.save({name:'磁盘保存',snapshot});await store.close();store=createDraftStore(facility);assert.equal((await store.get(entry.id)).snapshot.input.author,'作者');await store.close();console.log('REAL_DSH_DRAFT_DURABILITY_PASS');})().catch(error=>{console.error(error.message);process.exitCode=1});`;
 try{const result=spawnSync(electron,['-e',code],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},encoding:'utf8',maxBuffer:65536});assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/REAL_DSH_DRAFT_DURABILITY_PASS/);}finally{rmSync(root,{recursive:true,force:true});}
});
