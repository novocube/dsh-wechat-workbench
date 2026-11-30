import{test}from'node:test';import assert from'node:assert/strict';
import{createAI,WorkbenchAPIError}from'../src/ai.js';import{createWorkbench}from'../src/workbench.js';import{DEFAULT_CONFIG}from'../src/settings.js';
const config={...DEFAULT_CONFIG,tokenSaved:true,imageTokenSaved:true};
const json=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});

test('W37: settings and draft-list reads recover from initial 404s with bounded GET-only retries',async()=>{
 const counts={settings:0,drafts:0};const api=createAI({retryDelays:[0,0],fetcher:async(url,options)=>{assert.equal(options.method,'GET');const key=url.endsWith('settings')?'settings':'drafts';counts[key]++;if(counts[key]<3)return new Response(null,{status:404});return json(key==='settings'?{config}:{drafts:[]});}});
 const actions=createWorkbench({...api});await Promise.all([actions.restoreConfig(),actions.refreshDrafts()]);
 assert.deepEqual(counts,{settings:3,drafts:3});const s=actions.getSnapshot();assert.equal(s.config.tokenSaved,true);assert.equal(s.configLoadIssue,null);assert.equal(s.draftLibraryIssue,null);assert.equal(s.draftLibraryLoaded,true);assert.equal(s.error,null);assert.equal(s.draftError,null);
});

test('W37/W38: persistent outage ends after fixed attempts; retry clears local issues without erasing inputs, config, or operation errors',async()=>{
 let available=false,gets=0;const api=createAI({retryDelays:[0,0],fetcher:async url=>{gets++;return available?json(url.endsWith('settings')?{config}:{drafts:[]}):new Response(null,{status:404});}});
 const actions=createWorkbench({...api,config:{...config,token:'memory-token'},renderArtwork:async({kind})=>({name:kind}),persistConfig:async()=>{throw Error('保存操作的错误仍需保留');}});
 await actions.saveConfig(config);const previousError=actions.getSnapshot().error;actions.edit('body','当前输入不会丢失');await actions.saveConfig(config);
 const original=actions.getSnapshot().config;await Promise.all([actions.restoreConfig(),actions.refreshDrafts()]);assert.equal(gets,6);let s=actions.getSnapshot();assert.equal(s.error,previousError);assert.equal(s.config,original);assert.equal(s.configLoadIssue.status,404);assert.equal(s.draftLibraryIssue.status,404);assert.equal(s.draftLibraryLoaded,false);assert.equal(s.draftError,null);
 await actions.formatOriginal();assert.equal(actions.getSnapshot().draft.body,'当前输入不会丢失');assert.equal(actions.getSnapshot().busy,false);assert.equal(actions.getSnapshot().configLoadIssue.status,404);
 await actions.saveConfig(config);available=true;const revision=actions.getSnapshot().contentRevision;await Promise.all([actions.restoreConfig(),actions.refreshDrafts()]);s=actions.getSnapshot();assert.equal(s.configLoadIssue,null);assert.equal(s.draftLibraryIssue,null);assert.equal(s.error,previousError);assert.equal(s.input.body,'当前输入不会丢失');assert.equal(s.contentRevision,revision);assert.equal(s.config.token,'memory-token');
});

test('W37: no automatic retry for settings writes, model requests, auth failures, or malformed successful settings',async()=>{
 for(const action of ['save','article','image']){
   let calls=0;const api=createAI({retryDelays:[0,0],fetcher:async(_url,options)=>{calls++;assert.equal(options.method,'POST');return new Response(null,{status:503});}});
   const value={...DEFAULT_CONFIG,token:'fake-test-only',imageToken:'fake-test-only'};
   const pending=action==='save'?api.persistConfig({config:value}):action==='article'?api.generateArticle({config:value,input:{title:'',author:'',summary:'',body:'正文'}}):api.generateImage({config:value,kind:'cover',draft:{title:'标题',summary:'摘要'},preferences:{}});
   await assert.rejects(pending,/稍后重试/);assert.equal(calls,1);
 }
 for(const mode of ['auth','schema']){let calls=0;const api=createAI({retryDelays:[0,0],fetcher:async()=>{calls++;return mode==='auth'?new Response(null,{status:401}):json({config:{}});}});await assert.rejects(api.loadConfig());assert.equal(calls,1);}
});

test('W37: cancellation during a read retry delay prevents any later attempts',async()=>{
 let calls=0;const api=createAI({retryDelays:[100,100],fetcher:async()=>{calls++;return new Response(null,{status:404});}}),controller=new AbortController();
 const pending=api.loadConfig({signal:controller.signal}),rejected=assert.rejects(pending,error=>error.name==='AbortError');await new Promise(resolve=>setTimeout(resolve,5));controller.abort();await rejected;assert.equal(calls,1);
});

test('W37/W38: disposing aborts draft-list loading, and refresh does not erase a separate save error',async()=>{
 let signal;const actions=createWorkbench({draftStorage:{list:({signal:value})=>{signal=value;return new Promise((resolve,reject)=>value.addEventListener('abort',()=>reject(value.reason),{once:true}));}}});
 const pending=actions.refreshDrafts();actions.dispose();await pending;assert.equal(signal.aborted,true);
 const store={save:async()=>{throw Error('草稿保存失败');},list:async()=>{throw new WorkbenchAPIError('unavailable',{status:404,retryable:true});}};
 const another=createWorkbench({draftStorage:store});another.edit('body','素材');await another.saveDraft();assert.equal(another.getSnapshot().draftError,'草稿保存失败');await another.refreshDrafts();assert.equal(another.getSnapshot().draftError,'草稿保存失败');assert.equal(another.getSnapshot().draftLibraryIssue.status,404);
});
