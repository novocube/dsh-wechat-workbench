import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const electron=process.env.DSH_QA_ELECTRON||'/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness';
const runtime=process.env.DSH_QA_WEBSERVER||'/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-host-webserver';
const host=fileURLToPath(new URL('../src/host.js',import.meta.url));

test('W21: real installed DSH WebServer matches plugin routes and reproduces the old trailing-slash failure',{skip:!existsSync(electron)},()=>{
 const code=`const assert=require('node:assert/strict');const {WebServer}=require(${JSON.stringify(runtime)});const plugin=require(${JSON.stringify(host)});const router=Object.create(WebServer.prototype);router.exact=new Map();router.prefixes=new Map();const disposers=[];const ctx={webServer:router,credentials:{},connection:{},effect:fn=>{const close=fn();disposers.push(close);return close;}};plugin.apply(ctx);assert.equal(plugin.API_PREFIX.endsWith('/'),false);for(const name of ['settings','article','image','sources','test']){const route=router.match('/wechat-workbench/api/'+name);assert.ok(route,name);assert.equal(route.path,plugin.API_PREFIX);assert.equal(typeof route.handler,'function');}const legacy={kind:'prefix',path:'/legacy/api/',handler(){}};router.register(legacy);assert.equal(router.match('/legacy/api/settings'),undefined);assert.equal(router.match('/wechat-workbench/api-suffix/settings'),undefined);for(const close of disposers.reverse())close();assert.equal(router.match('/wechat-workbench/api/settings'),undefined);console.log('REAL_DSH_ROUTER_PASS');`;
 const result=spawnSync(electron,['-e',code],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},encoding:'utf8',maxBuffer:1024*1024});
 assert.equal(result.status,0,(result.stderr||result.stdout).slice(-3000));assert.match(result.stdout,/REAL_DSH_ROUTER_PASS/);
});
