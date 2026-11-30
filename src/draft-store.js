import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {defineDomain,domainTable} from '@deepseek-ai/dsh-storage-domain';
import {normalizeSavedSnapshot,draftName,snapshotBytes,MAX_DRAFTS,MAX_LIBRARY_BYTES} from './saved-drafts.js';

const record=z.object({id:z.string().uuid(),name:z.string().transform(draftName),revision:z.number().int().positive(),createdAt:z.string().datetime(),updatedAt:z.string().datetime(),snapshot:z.unknown().transform(normalizeSavedSnapshot),bytes:z.number().int().nonnegative()});
export const DRAFT_DOMAIN=defineDomain({name:'novocube_wechat_drafts',version:1,layout:'per-record',tables:{drafts:domainTable(record)}});
const validId=id=>{if(typeof id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))throw new Error('草稿 ID 无效。');return id;};
const metadata=entry=>({id:entry.id,name:entry.name,revision:entry.revision,createdAt:entry.createdAt,updatedAt:entry.updatedAt,bytes:entry.bytes,hasArticle:!!entry.snapshot.draft});
/** Native DSH domain owns files, atomic writes and lifetime outside this package. */
export function createDraftStore(storageDomain){
  let pending,tail=Promise.resolve(),closed=false;
  const domain=()=>{if(closed)throw new Error('草稿箱已关闭，请重新打开工作台。');if(!storageDomain?.open)throw new Error('草稿存储不可用，请检查 DSH 存储服务。');return pending??=storageDomain.open(DRAFT_DOMAIN);};
  const enqueue=fn=>{const job=tail.then(fn);tail=job.catch(()=>{});return job;};
  const existing=(table,id,revision)=>{const value=table.get(validId(id));if(!value)throw new Error('草稿不存在，可能已被其他窗口删除。');if(revision!==value.revision)throw new Error('草稿已在其他窗口更新，请重新打开或另存为新草稿。');return value;};
  return{
    async list(){await tail;const table=(await domain()).table('drafts');return [...table.entries()].map(([,value])=>metadata(value)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));},
    async get(id){await tail;const value=(await domain()).table('drafts').get(validId(id));if(!value)throw new Error('草稿不存在，可能已被删除。');return value;},
    save({id,name,expectedRevision,snapshot}){return enqueue(async()=>{
      const table=(await domain()).table('drafts'),clean=normalizeSavedSnapshot(snapshot),bytes=snapshotBytes(clean),previous=id?existing(table,id,expectedRevision):null;
      if(!previous&&table.size>=MAX_DRAFTS)throw new Error('草稿箱已达 50 份，请删除不再需要的草稿后再保存。');
      const total=[...table.entries()].reduce((sum,[,value])=>sum+value.bytes,0)-(previous?.bytes||0)+bytes;
      if(total>MAX_LIBRARY_BYTES)throw new Error('草稿箱超过 256 MiB，请删除部分草稿或减少图片。');
      const now=new Date().toISOString(),value={id:previous?.id||randomUUID(),name:draftName(name),revision:(previous?.revision||0)+1,createdAt:previous?.createdAt||now,updatedAt:now,snapshot:clean,bytes};
      await table.put(value.id,value);return metadata(value);
    });},
    rename({id,name,expectedRevision}){return enqueue(async()=>{const table=(await domain()).table('drafts'),previous=existing(table,id,expectedRevision),value={...previous,name:draftName(name),revision:previous.revision+1,updatedAt:new Date().toISOString()};await table.put(id,value);return metadata(value);});},
    delete({id,expectedRevision}){return enqueue(async()=>{const table=(await domain()).table('drafts');existing(table,id,expectedRevision);await table.delete(id);return{id};});},
    async close(){closed=true;await tail;if(pending)await(await pending).close();},
  };
}
