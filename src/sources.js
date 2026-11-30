import { parse } from 'parse5';
import { readLimited } from './host-ai.js';
export function sourceURLs(values) {
  const list = typeof values === 'string' ? values.split(/\s+/).filter(Boolean) : values;
  if (!Array.isArray(list) || !list.length || list.length > 4) throw new Error('请填写 1–4 个素材链接，每行一个。');
  return [...new Set(list.map(value => {
    if (typeof value !== 'string' || value.length > 3000) throw new Error('素材链接过长或无效。');
    let url; try { url = new URL(value); } catch { throw new Error('请填写完整的 HTTPS 素材链接。'); }
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('素材仅支持公开 HTTPS 链接，不含账号和密码。');
    url.hash = ''; return url.href;
  }))];
}
const skip = new Set(['script','style','noscript','template','nav','footer','header','form','button','iframe','svg','canvas','aside']);
const blockTags = new Set(['p','div','section','h1','h2','h3','h4','h5','h6','li','blockquote','tr','br','article','main']);
function textContent(root) {
  const parts = [], stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (node === '\n') { parts.push('\n'); continue; }
    if (skip.has(node.tagName) || node.attrs?.some(x => x.name === 'hidden' || x.name === 'aria-hidden' && x.value === 'true')) continue;
    if (node.nodeName === '#text') parts.push(node.value);
    else {
      if (blockTags.has(node.tagName)) { parts.push('\n'); stack.push('\n'); }
      if (node.childNodes) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
    }
  }
  return parts.join('').replace(/[\t \u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export function extractSource(html, url) {
  const root = parse(html), stack = [root], candidates = []; let title = '', body = root;
  while (stack.length) {
    const node = stack.pop();
    if (node.tagName === 'title' && !title) title = textContent(node);
    if (node.tagName === 'body') body = node;
    if (node.tagName === 'meta' && node.attrs?.some(x => x.name === 'property' && x.value === 'og:title')) title = node.attrs.find(x => x.name === 'content')?.value || title;
    if (['article','main'].includes(node.tagName) || node.attrs?.some(x => x.name === 'id' && x.value === 'js_content')) candidates.push(node);
    if (node.childNodes) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  const content = (candidates.length ? candidates.map(textContent).sort((a,b) => b.length-a.length)[0] : textContent(body));
  if (content.length < 100 || /^(安全验证|访问验证|登录|Sign in|Access denied|Just a moment|Please enable JavaScript)/i.test(content.slice(0,160)) || /安全验证|验证码|环境异常|访问过于频繁/.test(title)) throw new Error('网页需要登录、验证或没有可读取正文，请手动粘贴素材。');
  return { url, title: title.slice(0,200) || new URL(url).hostname, text: content.slice(0,12000), truncated: content.length > 12000 };
}
export async function readSourcesRemote({ urls, signal }, fetcher = fetch) {
  const sources = [];
  for (const url of sourceURLs(urls)) {
    signal?.throwIfAborted();
    try {
      const response = await fetcher(url, { signal, redirect: 'error', credentials: 'omit', headers: { accept: 'text/html,text/plain;q=0.9', 'accept-encoding': 'identity', 'user-agent': 'NovoEditorialWorkbench/0.2 (user-requested material reader)' } });
      if (!response.ok) { await response.body?.cancel(); throw new Error('网页无法访问，请手动粘贴素材。'); }
      const contentType = response.headers.get('content-type') || '';
      if (!/^(text\/html|application\/xhtml\+xml|text\/plain)(?:;|$)/i.test(contentType)) { await response.body?.cancel(); throw new Error('仅支持网页或纯文本素材，其他格式请手动粘贴正文。'); }
      const bytes = await readLimited(response, 2 * 1024 * 1024);
      const declared = /charset=["']?([^;\s"']+)/i.exec(contentType)?.[1] || 'utf-8';
      let html; try { html = new TextDecoder(declared).decode(bytes); } catch { html = new TextDecoder().decode(bytes); }
      if (/^text\/plain/i.test(contentType)) html = `<article>${html.replace(/[&<>]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[char]))}</article>`;
      sources.push(extractSource(html, url));
    } catch (error) {
      if (signal?.aborted) throw error;
      sources.push({ url, error: /^(网页|仅支持|素材|不支持|服务)/.test(error.message) ? error.message : '素材读取失败，请手动粘贴正文。' });
    }
  }
  return { sources };
}
