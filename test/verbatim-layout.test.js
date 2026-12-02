import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorkbench} from '../src/workbench.js';
import {EMPTY_INPUT} from '../src/draft.js';
import {serializeSavedSnapshot, restoreSavedSnapshot} from '../src/saved-drafts.js';

// W54: 只排版（verbatim）模式——对已确认的成稿重新排版，文字内容逐字不变，
// 不调用任何模型，不读取左侧素材；模板/已上传图片保留，风格与版式仍可更新。
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
const asset = (source = 'template') => ({ source, name: 'photo.png', mime: 'image/png', blob: new Blob([png], { type: 'image/png' }) });

const make = (options = {}) => {
  const calls = { article: 0, image: 0, artwork: 0 };
  const actions = createWorkbench({
    renderArtwork: async () => { calls.artwork++; return asset('template'); },
    readArtworkFile: async () => asset('upload'),
    generateArticle: async () => { calls.article++; throw new Error('文字模型不应被调用'); },
    generateImage: async () => { calls.image++; throw new Error('图片模型不应被调用'); },
    config: { token: 'x', model: 'm' },
    ...options,
  });
  return { actions, calls };
};

const seed = async (actions, body = '第一段  双空格保留\n\n## 标题二\n\n- 项目一\n- 项目二', { title = '确认标题', author = '确认作者', summary = '确认摘要' } = {}) => {
  for (const [key, value] of Object.entries({ ...EMPTY_INPUT, title, author, summary, body })) actions.edit(key, value);
  await actions.formatOriginal();
};

test('W54: 只排版逐字保留已确认成稿，不调用模型，版式与模板图正常产出', async () => {
  const { actions, calls } = make();
  await seed(actions);
  const prev = actions.getSnapshot().draft;
  await actions.layoutOnly();
  const next = actions.getSnapshot().draft;
  assert.equal(next.body, prev.body, '正文必须逐字不变');
  assert.equal(next.title, prev.title, '标题必须不变');
  assert.equal(next.author, prev.author, '作者必须不变');
  assert.equal(next.summary, prev.summary, '摘要必须不变');
  assert.deepEqual(next.blocks, prev.blocks, '正文块结构必须不变');
  assert.equal(next.revision, prev.revision + 1);
  assert.equal(next.verbatim, true);
  assert.equal(next.generatedBy, 'local');
  assert.equal(calls.article, 0, '不得调用文字模型');
  assert.equal(calls.image, 0, '不得调用图片模型');
  assert.ok(calls.artwork >= 1, '模板排版图仍应产出');
  assert.equal(actions.getSnapshot().busy, false);
});

test('W54: 偏好为 AI 配图时也只排版不触网，模板图替代 AI 图', async () => {
  const { actions, calls } = make({ preferences: { mode: 'ai', imageMode: 'ai', styles: ['business'] } });
  await seed(actions);
  await actions.layoutOnly();
  assert.equal(calls.article, 0);
  assert.equal(calls.image, 0);
  const next = actions.getSnapshot().draft;
  assert.equal(next.preferences.imageMode, 'template');
  assert.deepEqual(next.preferences.styles, ['business'], '所选风格仍应生效');
  assert.equal(next.cover?.source, 'template');
});

test('W54: 左侧素材改动不影响已确认成稿，也不误标为已应用', async () => {
  const { actions } = make();
  await seed(actions, '已确认正文');
  const prev = actions.getSnapshot().draft;
  const appliedBefore = actions.getSnapshot().appliedVersion;
  actions.edit('body', '左侧改成了别的素材');
  const inputVersionAfterEdit = actions.getSnapshot().inputVersion;
  await actions.layoutOnly();
  const snap = actions.getSnapshot();
  assert.equal(snap.draft.body, '已确认正文');
  assert.equal(snap.draft.title, prev.title);
  assert.equal(snap.draft.verbatim, true);
  assert.equal(snap.appliedVersion, appliedBefore, '不得把未应用的左侧素材标记为已应用');
  assert.equal(snap.inputVersion, inputVersionAfterEdit);
});

test('W54: 没有已确认成稿时只排版是空操作', async () => {
  const { actions, calls } = make();
  actions.edit('body', '只有左侧素材');
  await actions.layoutOnly();
  const snap = actions.getSnapshot();
  assert.equal(snap.draft, null);
  assert.equal(calls.artwork, 0);
  assert.equal(calls.article, 0);
  assert.equal(snap.busy, false);
  assert.equal(snap.error, null);
});

test('W54: 已上传封面保留；verbatim 标志随草稿快照往返', async () => {
  const { actions } = make();
  await seed(actions, '确认的正文内容');
  await actions.replacePhoto('cover', new File([png], 'my.png', { type: 'image/png' }), false);
  await actions.layoutOnly();
  const snap = actions.getSnapshot();
  assert.equal(snap.draft.cover?.source, 'upload', '已上传图片必须保留');
  assert.equal(snap.draft.body, '确认的正文内容');
  const wire = await serializeSavedSnapshot({ ...snap, config: {} });
  assert.equal(wire.draft.verbatim, true, '快照应带 verbatim 标志');
  const restored = restoreSavedSnapshot(JSON.parse(JSON.stringify(wire)), 99);
  assert.equal(restored.draft.verbatim, true);
  assert.equal(restored.draft.body, '确认的正文内容');
  assert.equal(restored.draft.title, snap.draft.title);
  assert.equal(restored.draft.cover?.blob?.size, png.length);
});
