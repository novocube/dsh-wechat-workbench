import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFragment } from 'parse5';
import { readVisualBody } from '../src/editor.js';
import { createDraft, EMPTY_INPUT, renderEditableBody, clipboardPayload } from '../src/draft.js';
const node = source => ({ nodeType: source.nodeName === '#text' ? 3 : 1, nodeName: source.tagName?.toUpperCase() || source.nodeName, nodeValue: source.value, childNodes: (source.childNodes||[]).map(node), getAttribute: name=>source.attrs?.find(attr=>attr.name===name)?.value });
const dom = html => node(parseFragment(html));

test('W24/W25: visual formatting round-trips into headings, bold, lists and quotes',()=>{
 const value=readVisualBody(dom('<h2>文章主题</h2><p>清晰的<strong>重点</strong>。</p><ul><li>第一项</li><li>第二项</li></ul><blockquote>编辑观点</blockquote>'));
 assert.equal(value.body,'## 文章主题\n\n清晰的**重点**。\n\n- 第一项\n- 第二项\n\n> 编辑观点');
 const draft=createDraft({...EMPTY_INPUT,body:value.body},1),html=clipboardPayload(draft).html;
 assert.match(html,/<h2/);assert.match(html,/<strong>重点<\/strong>/);assert.match(html,/<ul/);assert.match(html,/<blockquote/);
});

test('W24: visual image position follows the text before it and captions do not enter article content',()=>{
 const value=readVisualBody(dom('<p>首段</p><figure data-ww-illustration="true" contenteditable="false"><img src="blob:local"><figcaption>配图说明</figcaption></figure><p>第二段</p>'));
 assert.equal(value.body,'首段\n\n第二段');assert.equal(value.hasIllustration,true);assert.equal(value.illustrationAfter,'b1');
 const end=readVisualBody(dom('<p>首段</p><p>第二段</p><figure data-ww-illustration="true"></figure>'));assert.equal(end.illustrationAfter,null);
});

test('W25: browser-generated nested paragraphs retain their boundaries inside quotes',()=>{
 const value=readVisualBody(dom('<blockquote><div>第一段</div><div>第二段<strong>重点</strong></div></blockquote>'));
 assert.equal(value.body,'> 第一段\n>\n> 第二段**重点**');
 const draft=createDraft({...EMPTY_INPUT,body:value.body},1);
 assert.match(clipboardPayload(draft).html,/第一段<br><br>第二段<strong>重点<\/strong>/);
});

test('W25: executable nodes and remote image addresses are excluded; editor rendering accepts only blob images',()=>{
 const value=readVisualBody(dom('<script>alert(1)</script><style>bad()</style><p onclick="bad()">可用<strong>文字</strong><img src="https://external.invalid/tracker"></p><iframe>不可用</iframe>'));
 assert.equal(value.body,'可用**文字**');assert.equal(value.hasIllustration,false);
 const draft={...createDraft({...EMPTY_INPUT,body:'正文'},1),illustration:{}};
 assert.doesNotMatch(renderEditableBody(draft,{imageURL:'https://external.invalid/a.png'}),/<img|external.invalid/);
 assert.match(renderEditableBody(draft,{imageURL:'blob:https://local/123'}),/contenteditable="false".*<img/);
});
