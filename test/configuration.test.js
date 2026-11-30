import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createAI, readAPIResponse } from '../src/ai.js';
import { createHandler } from '../src/host.js';
import { createVault, CREDENTIAL_RECORD } from '../src/vault.js';
import { DEFAULT_CONFIG } from '../src/settings.js';
import { createWorkbench } from '../src/workbench.js';

const full={...DEFAULT_CONFIG,token:'saved-test-secret',imageToken:'saved-image-secret'};
const response=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
function memoryCredentials() {
  let record, writes=0,queue=Promise.resolve();
  return {readRecord:async key=>{assert.equal(key,CREDENTIAL_RECORD);return record;},modifyRecord(key,mutate){assert.equal(key,CREDENTIAL_RECORD);const run=queue.then(async()=>{const next=await mutate(record);if(next!==undefined){record=next;writes++;}return record;});queue=run.catch(()=>{});return run;},writes:()=>writes};
}

test('W18/W38: empty 404/405 has a friendly message with status kept as diagnostic metadata', async () => {
  for(const status of [404,405]) await assert.rejects(readAPIResponse(new Response(null,{status})),error=>/稍后重试/.test(error.message)&&!/(HTTP|Token|重启|路由|版本)/.test(error.message)&&error.status===status&&error.retryable===true&&!(error instanceof SyntaxError));
  for(const item of [new Response(null,{status:200}),new Response('<html>server</html>',{status:502}),new Response('{"bad":'),new Response('null'),new Response('[]')]) await assert.rejects(readAPIResponse(item),error=>!(error instanceof SyntaxError)&&!error.message.includes('<html>'));
  for(const status of [401,403])await assert.rejects(readAPIResponse(new Response(null,{status})),/登录状态/);
  const stream=new ReadableStream({start(controller){controller.error(Error('read interrupted'));}});
  await assert.rejects(readAPIResponse(new Response(stream)),/读取中断/);
});

test('W18/W19: invalid settings responses do not reset saved state or expose error-body secrets', async () => {
  const ai=createAI({fetcher:async()=>response({})});await assert.rejects(ai.loadConfig(),/配置不完整/);
  const leaking=createAI({fetcher:async()=>new Response(JSON.stringify({error:'错误 '+full.token}),{status:400})});
  await assert.rejects(leaking.persistConfig({config:full}),error=>!error.message.includes(full.token));
});

test('W19: no startup writes; credential records outlive new plugin vault instances and never return secrets to the client', async () => {
  const credentials=memoryCredentials(),vault=createVault(credentials);
  const empty=await vault.getPublic();assert.equal(empty.tokenSaved,false);assert.equal(credentials.writes(),0);
  const saved=await vault.save(full);assert.equal(saved.token,'');assert.equal(saved.imageToken,'');assert.equal(saved.tokenSaved,true);assert.equal(saved.imageTokenSaved,true);
  assert.doesNotMatch(JSON.stringify(saved),/saved-test-secret|saved-image-secret/);
  const restarted=createVault(credentials);assert.equal((await restarted.resolve()).token,full.token);assert.equal((await restarted.resolve()).imageToken,full.imageToken);
  assert.equal(credentials.writes(),1);await restarted.getPublic();assert.equal(credentials.writes(),1);
});

test('W19: blank tokens, model changes, presets and concurrent settings writes preserve existing credentials', async () => {
  const credentials=memoryCredentials(),vault=createVault(credentials);await vault.save(full);
  await Promise.all([vault.save({...DEFAULT_CONFIG,model:'new-model'}),vault.save({...DEFAULT_CONFIG,imageModel:'new-image-model'})]);
  assert.equal((await vault.resolve()).token,full.token);assert.equal((await vault.resolve()).imageToken,full.imageToken);
  await assert.rejects(vault.save({}),/不完整/);assert.equal((await vault.resolve()).token,full.token);
  await vault.save({...DEFAULT_CONFIG,token:'new-explicit-token'});assert.equal((await vault.resolve()).token,'new-explicit-token');assert.equal((await vault.resolve()).imageToken,full.imageToken);
  await vault.save(DEFAULT_CONFIG,{useTextTokenForImages:true});assert.equal((await vault.resolve()).imageToken,'');assert.equal((await vault.resolve()).token,'new-explicit-token');
});

test('W19: fake saved-token flags from the browser do not manufacture a credential', async () => {
  const config=await createVault(memoryCredentials()).resolve({...DEFAULT_CONFIG,tokenSaved:true,imageTokenSaved:true});
  assert.equal(config.token,'');assert.equal(config.tokenSaved,false);assert.equal(config.imageTokenSaved,false);
});

test('W19: Host settings save and restore are authenticated, public-only, and model requests resolve the saved token', async t => {
  const credentials=memoryCredentials();let authorized=false,auth;
  const app=createHandler({credentials,connection:{requestRejection:()=>authorized?null:401}},async(_url,options)=>{auth=options.headers.Authorization;return response({choices:[{message:{content:JSON.stringify({title:'稿件',author:'',summary:'摘要',body:'整理后的完整正文',coverPrompt:'封面',illustrationPrompt:'正文图'})}}]});});
  const server=createServer(app.handle);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{app.close();server.closeAllConnections();server.close();});
  const root=`http://127.0.0.1:${server.address().port}/wechat-workbench/api/`;
  const post=(route,value,site='same-origin')=>fetch(root+route,{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':site},body:JSON.stringify(value)});
  assert.equal((await fetch(root+'settings')).status,401);assert.equal((await post('settings',{config:full})).status,401);
  authorized=true;assert.equal((await post('settings',{config:full},'cross-site')).status,403);assert.equal(credentials.writes(),0);
  let saved=await post('settings',{config:full});assert.equal(saved.status,200);const data=await saved.json();assert.equal(data.config.tokenSaved,true);assert.doesNotMatch(JSON.stringify(data),/saved-test-secret|saved-image-secret/);
  saved=await post('settings',{config:{...DEFAULT_CONFIG,model:'another-model'}});assert.equal(saved.status,200);
  const restored=await (await fetch(root+'settings')).json();assert.equal(restored.config.model,'another-model');assert.equal(restored.config.tokenSaved,true);
  const generated=await post('article',{config:restored.config,input:{title:'',author:'',summary:'',body:'粗稿内容'},preferences:{}});assert.equal(generated.status,200);assert.equal(auth,'Bearer '+full.token);
});

test('W19: failed saves retain current config; a late restore cannot overwrite a newer saved configuration', async () => {
  let resolveRestore,failSave=false;
  const state=createWorkbench({config:{...full,model:'original'},loadConfig:()=>new Promise(resolve=>{resolveRestore=resolve;}),persistConfig:async({config})=>{if(failSave)throw Error('DSH 保存失败');return {...config,token:'',imageToken:'',tokenSaved:true,imageTokenSaved:true};}});
  const restoring=state.restoreConfig();assert.equal(state.getSnapshot().configLoading,true);
  assert.equal(await state.saveConfig({...DEFAULT_CONFIG,model:'new-explicit',token:'new-token'}),true);
  resolveRestore({...DEFAULT_CONFIG,model:'old-restored',tokenSaved:true});await restoring;
  assert.equal(state.getSnapshot().config.model,'new-explicit');assert.equal(state.getSnapshot().config.token,'');assert.equal(state.getSnapshot().config.tokenSaved,true);
  failSave=true;const before=state.getSnapshot().config;assert.equal(await state.saveConfig({...DEFAULT_CONFIG,token:'replacement'}),false);assert.equal(state.getSnapshot().config,before);assert.match(state.getSnapshot().error,/保存失败/);
});

test('W22: save-and-test uses only confirmed settings and reports no success for an empty model response', async()=>{
 let called=0;
 const state=createWorkbench({config:{...DEFAULT_CONFIG,tokenSaved:true},testModel:async({config})=>{called++;assert.equal(config.tokenSaved,true);return{connected:true,model:config.model,latencyMs:8};}});
 assert.equal(await state.testConnection(),true);assert.equal(called,1);assert.equal(state.getSnapshot().connectionResult.model,DEFAULT_CONFIG.model);
 const bad=createWorkbench({config:{...DEFAULT_CONFIG,tokenSaved:true},testModel:async()=>({connected:false})});assert.equal(await bad.testConnection(),false);assert.equal(bad.getSnapshot().connectionResult,null);assert.match(bad.getSnapshot().error,/有效结果/);
});

test('W22: settings timeout is bounded and leaves the current config intact',async()=>{
 const ai=createAI({timeouts:{settings:5},fetcher:(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))});
 // A pending AbortSignal timeout does not itself keep Node alive.
 const keepAlive=setTimeout(()=>{},100);
 try{await assert.rejects(ai.persistConfig({config:full}),/尚未确认成功/);}finally{clearTimeout(keepAlive);}
});
