import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceURLs, extractSource, readSourcesRemote } from '../src/sources.js';
const body = '媒体编辑需要围绕文章主题，筛选资料并核对事实，不能简单堆砌原文。'.repeat(12);
const html = `<title>AI 客服实践</title><nav>网站导航</nav><article><h1>实践报告</h1><p>${body}</p><script>secret()</script><style>.bad{}</style><form>提交密码</form><img src="https://example.com/tracker"></article><footer>版权信息</footer>`;
test('W15: extracts article text with source title, omitting scripts and chrome', () => {
  const source = extractSource(html,'https://example.com/a');
  assert.equal(source.title,'AI 客服实践'); assert.match(source.text,/实践报告/); assert.match(source.text,/媒体编辑/);
  assert.doesNotMatch(source.text,/secret|tracker|导航|提交密码|版权信息|bad/);
  assert.equal(extractSource(`<article>${body.repeat(100)}</article>`,'https://example.com').text.length,12000);
  assert.throws(() => extractSource('<title>安全验证</title><body>请登录</body>','https://example.com'), /验证/);
});
test('W15: validates URLs, limits four and deduplicates; never sends credentials', async () => {
  assert.equal(sourceURLs('https://example.com/a#x\nhttps://example.com/a').length,1);
  for (const bad of ['http://example.com','https://user:secret@example.com','javascript:alert(1)','https://example.com '.repeat(5)]) assert.throws(() => sourceURLs(bad));
  const result = await readSourcesRemote({ urls:['https://example.com/a'] },async (url,options) => { assert.equal(options.headers.Authorization,undefined); assert.equal(options.headers.cookie,undefined); assert.equal(options.credentials,'omit'); return new Response(html,{ headers:{'content-type':'text/html;charset=utf-8'} }); });
  assert.equal(result.sources[0].title,'AI 客服实践');
});
test('W15: non-web, login and HTTP failures become visible source errors', async () => {
  for (const response of [new Response('denied',{status:403}),new Response('pdf',{headers:{'content-type':'application/pdf'}}),new Response('请验证',{headers:{'content-type':'text/html'}})]) {
    const result = await readSourcesRemote({ urls:['https://example.com'] },async () => response);
    assert.ok(result.sources[0].error); assert.equal(result.sources[0].text,undefined);
  }
});
