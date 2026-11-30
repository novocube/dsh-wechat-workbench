import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDraft, parseBody, firstParagraphId, renderBody, clipboardPayload, moveIllustration, htmlDocument, MAX_BODY_LENGTH, EMPTY_INPUT } from '../src/draft.js';
import { copyRich, copyText } from '../src/clipboard.js';

const sample = '# 开源活动\n\n11 月 30 日在 **大会议室**，庄雪吟主持。\r\n\r\n## 流程\n- 入场\n- 现场演示\n> 自带电脑\n\n3. 三\n5. 五';

test('W02: parse and format without changing names, dates or ordered numbering', () => {
  const draft = createDraft({ ...EMPTY_INPUT, body: sample }, 1);
  assert.equal(draft.title, '开源活动');
  assert.equal(draft.summary, '11 月 30 日在 大会议室，庄雪吟主持。');
  assert.equal(firstParagraphId(draft.blocks), 'b2');
  const { html, text } = clipboardPayload(draft);
  assert.match(html, /<strong>大会议室<\/strong>/);
  assert.match(html, /<h2 style/);
  assert.match(html, /<ul style/);
  assert.match(html, /<blockquote style/);
  assert.match(html, /<ol start="3"/);
  assert.match(html, /<ol start="5"/);
  assert.match(text, /3\. 三\n\n5\. 五/);
  assert.equal(createDraft({ ...EMPTY_INPUT, body: sample, title: '手填标题', summary: '手填摘要', author: '作者' }, 1).summary, '手填摘要');
  assert.equal(createDraft({ ...EMPTY_INPUT, body: sample, title: '甲'.repeat(40) }, 1).title.length, 40);
  assert.throws(() => createDraft({ ...EMPTY_INPUT, body: '  \r\n' }, 1), /empty-body/);
  assert.throws(() => parseBody('a'.repeat(MAX_BODY_LENGTH + 1)), /body-too-long/);
});

test('W05/W06: body handoff marks the same insertion point as the photo in preview', () => {
  const draft = { ...createDraft({ ...EMPTY_INPUT, title: '不在正文里', author: '另填作者', body: '第一段\n\n第二段' }, 1), illustration: { source: 'upload' } };
  assert.match(renderBody(draft, { imageURL: 'blob:https://trusted.invalid/123' }), /第一段.*<img src="blob:.*第二段/);
  assert.match(clipboardPayload(draft).html, /第一段.*在此插入正文配图.*第二段/);
  assert.equal(clipboardPayload(draft).text, '第一段\n\n【在此插入正文配图】\n\n第二段');
  const moved = moveIllustration(draft, 'b2');
  assert.match(htmlDocument(moved), /第二段.*在此插入正文配图/);
  assert.doesNotMatch(clipboardPayload(draft).html, /另填作者|不在正文里|<img/);
  assert.doesNotMatch(clipboardPayload({ ...draft, illustration: null }).text, /插入正文配图/);
  assert.equal(firstParagraphId(parseBody('# 标题\n- 要点')), null);
});

test('W08: pasted HTML, links and unsupported syntax are literal text', () => {
  const draft = createDraft({ ...EMPTY_INPUT, title: '</title><script>alert(1)</script>', body: '<img src=x onerror=alert(1)>\n\n**<script>alert(1)</script>**\n\n![x](https://external.invalid/no.png)\n\n```html\n<div>literal</div>\n# not a heading\n```' }, 1);
  const html = htmlDocument(draft);
  assert.doesNotMatch(html, /<script|<img|<div>literal|<h2[^>]*>not a heading/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /<strong>&lt;script&gt;/);
  assert.match(html, /!\[x\]\(https:\/\/external\.invalid\/no\.png\)/);
  const remote = renderBody({ ...draft, illustration: {} }, { imageURL: 'https://external.invalid/no.png' });
  assert.doesNotMatch(remote, /<img/);
  assert.doesNotMatch(renderBody({ ...draft, illustration: {} }, { imageURL: 'blob:bad" onerror="x' }), /<img/);
});

test('W05: a rich copy really sends both MIME representations or fails', async () => {
  class Item { constructor(data) { this.data = data; } }
  let given;
  await copyRich({ html: '<p>正文</p>', text: '正文' }, { async write(items) { given = items; } }, Item);
  assert.equal(await given[0].data['text/html'].text(), '<p>正文</p>');
  assert.equal(await given[0].data['text/plain'].text(), '正文');
  await assert.rejects(copyRich({ html: 'x', text: 'x' }, {}, Item), /rich-clipboard-unavailable/);
  await assert.rejects(copyRich({ html: 'x', text: 'x' }, { async write() { throw Error('denied'); } }, Item), /denied/);
  await copyText('标题', { async writeText(value) { assert.equal(value, '标题'); } });
});

test('W10: selected style affects both preview and rich-text delivery', () => {
  const draft=createDraft({...EMPTY_INPUT,body:'## 标题\n\n> 观点\n\n正文'},1);
  const tech={...draft,preferences:{styles:['tech']}};
  const business={...draft,preferences:{styles:['business']}};
  assert.match(renderBody(tech),/#5366db/);assert.match(clipboardPayload(tech).html,/#5366db/);
  assert.match(renderBody(business),/#226e89/);assert.notEqual(renderBody(tech),renderBody(business));
});
