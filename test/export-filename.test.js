import {test} from 'node:test';
import assert from 'node:assert/strict';
import {articleHtmlFilename} from '../src/export-filename.js';

test('W43: HTML names follow the current article title, including Chinese and emoji', () => {
  assert.equal(articleHtmlFilename('周末读书会：一起读懂 AI'), '周末读书会：一起读懂 AI.html');
  assert.equal(articleHtmlFilename('标题修改后'), '标题修改后.html');
  assert.equal(articleHtmlFilename('  Research 🧬 notes  '), 'Research 🧬 notes.html');
  assert.equal(articleHtmlFilename('一份稿件.HTML'), '一份稿件.html');
});

test('W43: unusable titles fall back to the localized default without path/control characters', () => {
  for (const title of [undefined, null, '', '  ', '..', '\u0000\u007f', '/\\:*?"<>|']) {
    assert.equal(articleHtmlFilename(title), '公众号排版正文.html');
    assert.equal(articleHtmlFilename(title, 'wechat-article-body.html'), 'wechat-article-body.html');
  }
  assert.equal(articleHtmlFilename('../活动/安排\\说明:怎么做?\n第二天\u0000'), '-活动-安排-说明-怎么做- 第二天.html');
  for (const title of ['CON', 'nul', 'LPT1', 'COM9.report']) assert.ok(articleHtmlFilename(title).startsWith('_'));
});

test('W43: long Unicode names keep complete characters and fit a portable byte limit', () => {
  for (const title of ['标题'.repeat(160), '🧬'.repeat(150), 'a'.repeat(500)]) {
    const filename = articleHtmlFilename(title);
    assert.ok(new TextEncoder().encode(filename).length <= 200);
    assert.ok(filename.endsWith('.html'));
    assert.equal(filename.includes('\ufffd'), false);
    assert.equal(filename.slice(0, -5).endsWith(' '), false);
  }
});
