import {test} from 'node:test';
import assert from 'node:assert/strict';
import {z} from 'zod';
import {defineDomain as vendoredDefine, domainTable as vendoredTable} from '../src/domain-spec.js';
import {defineDomain as nativeDefine, domainTable as nativeTable} from '@deepseek-ai/dsh-storage-domain';

// W53: src/domain-spec.js 是 @deepseek-ai/dsh-storage-domain@0.2.2-rc.5 两个纯 spec 构建器的内嵌副本。
// 它必须与固定版本行为逐字一致（返回值相同、非法声明抛出相同信息），
// 这样原生 ctx.storageDomain.open() 收到的声明与以前完全相同。
const record = z.object({id: z.string().uuid(), n: z.number().int()});
const validSpec = () => ({name: 'novocube_wechat_drafts', version: 1, layout: 'per-record', tables: {drafts: vendoredTable(record)}});

test('W53: 内嵌 domainTable 与真实包返回相同结构', () => {
  assert.deepEqual(vendoredTable(record), nativeTable(record));
});

test('W53: 内嵌 defineDomain 对合法声明原样返回，且与真实包结果一致', () => {
  const spec = validSpec();
  const vendored = vendoredDefine(spec);
  const native = nativeDefine({name: 'novocube_wechat_drafts', version: 1, layout: 'per-record', tables: {drafts: nativeTable(record)}});
  assert.equal(vendored, spec);
  assert.deepEqual(vendored, native);
});

test('W53: 内嵌 defineDomain 对每种非法声明抛出与真实包相同的错误信息', () => {
  const badSpecs = [
    {name: 'Bad Name', version: 1, tables: {}},
    {name: 'ok_name', version: -1, tables: {}},
    {name: 'ok_name', version: 1.5, tables: {}},
    {name: 'ok_name', version: 2, compatibleVersions: [2], tables: {}},
    {name: 'ok_name', version: 1, layout: 'wide', tables: {}},
    {name: 'ok_name', version: 1, invalidRecords: 'drop', tables: {}},
    {name: 'ok_name', version: 1, tables: {'UPPER': nativeTable(record)}},
    {name: 'ok_name', version: 1, tables: {}, global: {schema: z.string().nullable(), initial: ''}},
  ];
  for (const bad of badSpecs) {
    let vendoredError, nativeError;
    try {vendoredDefine(bad);} catch (error) {vendoredError = error;}
    try {nativeDefine(bad);} catch (error) {nativeError = error;}
    assert.ok(vendoredError, `内嵌 defineDomain 应对 ${JSON.stringify(bad)} 抛错`);
    assert.ok(nativeError, `真实 defineDomain 应对 ${JSON.stringify(bad)} 抛错`);
    assert.equal(vendoredError.message, nativeError.message);
  }
});
