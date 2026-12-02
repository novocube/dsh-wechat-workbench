// 从 @deepseek-ai/dsh-storage-domain@0.2.2-rc.5（src/spec.ts:91-125，MIT，Copyright (c) 2026 DeepSeek）
// 原样内嵌的两个纯 spec 构建器：domainTable 与 defineDomain。
// 只复制声明式校验部分；运行时服务（open/table/事件）仍由 DSH 注入的 ctx.storageDomain 原生提供。
// 目的：宿主端零运行时外部依赖，任何安装方式（registry / file / 本地目录）都不受
// profile 侧 pnpm 依赖裁剪影响（SPEC W53）。
// 与固定版本的逐字行为一致性由 test/domain-spec.test.js 守护；升级 storage-domain 时必须同步本文件并更新该测试。
const UNIT_NAME_RE = /^[a-z][a-z0-9_]*$/; // 与 @deepseek-ai/dsh-storage@0.2.2-rc.5 的 UNIT_NAME_RE 相同

/** Declare one table. 与上游 domainTable 相同：返回 { valueSchema }。 */
export function domainTable(schema) {
  return { valueSchema: schema };
}

/** 与上游 defineDomain 相同的声明期校验；通过时原样返回 spec。 */
export function defineDomain(spec) {
  if (!UNIT_NAME_RE.test(spec.name)) throw new Error(`domain name '${spec.name}' must match ${UNIT_NAME_RE}`);
  if (!Number.isInteger(spec.version) || spec.version < 0) throw new Error(`domain '${spec.name}' version must be a non-negative integer, got ${spec.version}`);
  for (const compat of spec.compatibleVersions ?? []) if (!Number.isInteger(compat) || compat < 0 || compat >= spec.version) throw new Error(`domain '${spec.name}' compatibleVersions entries must be non-negative integers below version ${spec.version}, got ${compat}`);
  if (spec.layout !== void 0) {
    const layout = spec.layout;
    if (layout !== 'single' && layout !== 'per-record') throw new Error(`domain '${spec.name}' layout must be 'single' or 'per-record', got ${layout}`);
  }
  if (spec.invalidRecords !== void 0) {
    const policy = spec.invalidRecords;
    if (policy !== 'backup-and-skip') throw new Error(`domain '${spec.name}' invalidRecords must be 'backup-and-skip' when present, got ${policy}`);
  }
  for (const table of Object.keys(spec.tables)) if (!UNIT_NAME_RE.test(table)) throw new Error(`domain '${spec.name}' table name '${table}' must match ${UNIT_NAME_RE}`);
  if (spec.global !== void 0 && spec.global.schema.safeParse(null).success) throw new Error(`domain '${spec.name}' global schema must not accept null: null is the medium's "never written" sentinel, so a stored null could not round-trip`);
  return spec;
}
