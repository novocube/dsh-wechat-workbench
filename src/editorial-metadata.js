export function normalizeTitleCandidates(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length < 3 || value.length > 5 || value.some(title => typeof title !== 'string' || !title.trim() || Array.from(title).length > 64 || /[\r\n]/.test(title))) throw new Error('模型返回的推荐标题无效，请重试。');
  const titles = [...new Set(value.map(title => title.trim()))];
  if (titles.length < 3) throw new Error('模型返回的推荐标题重复，请重试。');
  return titles;
}
export function normalizeWritingReview(value) {
  if (value == null) return undefined;
  if (!value || !['applied', 'failed'].includes(value.status) || typeof value.beforeBody !== 'string' || value.beforeBody.length > 80000 || typeof value.detail !== 'string' || value.detail.length > 500) throw new Error('模型文风整理状态无效。');
  return { status: value.status, beforeBody: value.beforeBody, detail: value.detail, changed: value.changed === true };
}
export const normalizeAutoMetadata = value => ({ title: value?.title === true, summary: value?.summary === true });
