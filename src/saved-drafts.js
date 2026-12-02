import {createDraft,EMPTY_INPUT,MAX_BODY_LENGTH,moveIllustration} from './draft.js';
import {normalizePreferences} from './settings.js';
import {MAX_IMAGE_BYTES,inspectArtworkBytes} from './artwork.js';
import {normalizeCarouselConfig} from './animation.js';
import { normalizeMaterialImages, packMaterialImages, unpackMaterialImages } from './material-images.js';
import { normalizeTitleCandidates, normalizeWritingReview, normalizeAutoMetadata } from './editorial-metadata.js';

export const MAX_DRAFT_BYTES=36*1024**2,MAX_DRAFTS=50,MAX_LIBRARY_BYTES=256*1024**2;
const text=(value,max,label)=>{if(typeof value!=='string'||value.length>max)throw new Error(`草稿${label}无效或超过上限。`);return value;};
const fields=value=>Object.fromEntries(Object.keys(EMPTY_INPUT).map(key=>[key,text(value?.[key],key==='body'?MAX_BODY_LENGTH:2000,key)]));
export const draftName=value=>{if(typeof value!=='string'||!value.trim()||Array.from(value.trim()).length>80)throw new Error('草稿名需为 1–80 字。');return value.trim();};
function fromBase64(value){
  if(typeof value!=='string'||!value.length||value.length>Math.ceil(MAX_IMAGE_BYTES/3)*4||value.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw new Error('草稿图片内容无效或超过 8 MiB。');
  const raw=atob(value),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));if(bytes.length>MAX_IMAGE_BYTES)throw new Error('草稿图片超过 8 MiB。');return bytes;
}
function media(value,animation=false,bytesOnly=false){
  if(value==null)return null;
  const bytes=fromBase64(value.base64);let header;
  if(animation){
    const signature=String.fromCharCode(...bytes.slice(0,6));
    const width=bytes[6]|bytes[7]<<8,height=bytes[8]|bytes[9]<<8;
    if(!['GIF89a','GIF87a'].includes(signature)||bytes.length<14||bytes.at(-1)!==0x3b||width<1||height<1||width>8192||height>8192||width*height>16*1024**2)throw new Error('草稿 GIF 无效。');
    header={mime:'image/gif',width,height};
  }else{try{header=inspectArtworkBytes(bytes);}catch{throw new Error('草稿图片格式或尺寸无效。');}}
  const source=animation?'animation':['template','ai','upload'].includes(value.source)?value.source:'upload';
  const extension=header.mime==='image/jpeg'?'jpg':header.mime==='image/webp'?'webp':animation?'gif':'png';
  const name=typeof value.name==='string'?value.name.replace(/[\\/:*?"<>|\u0000-\u001f]/gu,'_').slice(0,120):`图片.${extension}`;
  const config=animation&&!bytesOnly?normalizeCarouselConfig(value.mode==='images'?{...value,images:(value.images||[]).map(item=>media(item))}:value):{};
  return {...header,name,source,base64:value.base64,truncated:value.truncated===true,...config};
}
/** Durable wire schema: only article data, never API settings, credentials, raw HTML or object URLs. */
export function normalizeSavedSnapshot(value){
  if(!value||value.schemaVersion!==1)throw new Error('草稿格式不受支持。');
  const input=fields(value.input),brief=text(value.brief,4000,'主题');
  const imageMaterials=normalizeMaterialImages(value.imageMaterials||[],{requireMedia:true}),autoMetadata=normalizeAutoMetadata(value.autoMetadata);
  if(!Array.isArray(value.sources)||value.sources.length>4||!Array.isArray(value.history)||value.history.length>16)throw new Error('草稿素材或改稿记录超过上限。');
  const sources=value.sources.map(item=>{
    const url=text(item.url,3000,'素材地址');let parsed;try{parsed=new URL(url);}catch{throw new Error('草稿素材地址无效。');}if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw new Error('草稿素材地址必须为 HTTPS。');
    return{url,title:text(item.title??'',200,'素材标题'),text:text(item.text??'',12000,'素材正文'),...(typeof item.error==='string'?{error:text(item.error,1000,'素材提示')}:{}),truncated:item.truncated===true};
  });
  let draft=null;
  if(value.draft){
    const raw=value.draft,plain=fields(raw);createDraft(plain,0);
    const after=raw.illustrationAfter===null?null:text(raw.illustrationAfter,16,'插图位置');
    draft={...plain,preferences:normalizePreferences(raw.preferences),generatedBy:raw.generatedBy==='ai'?'ai':'local',...(raw.verbatim===true?{verbatim:true}:{}),illustrationAfter:after,cover:media(raw.cover),illustration:media(raw.illustration),headerAnimation:media(raw.headerAnimation,true),coverPrompt:text(raw.coverPrompt??'',4000,'封面提示'),illustrationPrompt:text(raw.illustrationPrompt??'',4000,'配图提示')};
    if(raw.titleCandidates!==undefined)draft.titleCandidates=normalizeTitleCandidates(raw.titleCandidates);
    if(raw.writingReview!==undefined)draft.writingReview=normalizeWritingReview(raw.writingReview);
    if(raw.extraIllustrations!==undefined){if(!Array.isArray(raw.extraIllustrations)||raw.extraIllustrations.length+(draft.illustration?1:0)>12)throw new Error('草稿正文图最多 12 张。');const ids=new Set();draft.extraIllustrations=raw.extraIllustrations.map(picture=>{const id=text(picture.id,80,'图片 ID');if(!/^photo-[a-zA-Z0-9-]+$/.test(id)||ids.has(id))throw new Error('草稿图片 ID 无效。');ids.add(id);const asset=media(picture.asset);if(!asset)throw new Error('草稿图片无效。');return{id,asset,after:picture.after==null?null:text(picture.after,16,'图片位置')};});}
  }
  const history=value.history.map(item=>{
    if(!['user','assistant'].includes(item.role))throw new Error('草稿改稿记录无效。');
    return{role:item.role,text:text(item.text,4000,'改稿记录'),...(item.kind==='animation'?{kind:'animation'}:{}),...(Number.isSafeInteger(item.revision)?{revision:item.revision}:{})};
  });
  const result={schemaVersion:1,input,brief,sources,imageMaterials,autoMetadata,preferences:normalizePreferences(value.preferences),draft,draftCurrent:!!draft&&value.draftCurrent===true,includeIllustration:value.includeIllustration!==false,variant:Number.isInteger(value.variant)&&value.variant>=0&&value.variant<=2?value.variant:0,history};
  if(!Object.values(input).some(v=>v.trim())&&!brief.trim()&&!sources.length&&!imageMaterials.length&&!draft)throw new Error('草稿没有可保存的内容。');
  if(snapshotBytes(result)>MAX_DRAFT_BYTES)throw new Error('草稿超过 36 MiB，请减少图片或素材。');
  return result;
}
export const snapshotBytes=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
async function packAsset(asset,includeSources=true){
  if(!asset)return null;if(!(asset.blob instanceof Blob)||!asset.blob.size||asset.blob.size>MAX_IMAGE_BYTES)throw new Error('草稿图片无效或超过 8 MiB。');
  const bytes=new Uint8Array(await asset.blob.arrayBuffer()),parts=[];for(let i=0;i<bytes.length;i+=32768)parts.push(String.fromCharCode(...bytes.subarray(i,i+32768)));
  let config={};if(includeSources&&asset.source==='animation'){config=normalizeCarouselConfig(asset);if(config.mode==='images')config={...config,images:await Promise.all(config.images.map(image=>packAsset(image)))};}
  return{name:asset.name,source:asset.source,base64:btoa(parts.join('')),truncated:asset.truncated===true,...config};
}
export async function assetDataURL(asset,animation=false){if(!asset)return null;const clean=media(await packAsset(asset,false),animation,true);return `data:${clean.mime};base64,${clean.base64}`;}
export async function serializeSavedSnapshot(state){
  const draft=state.draft?{...fields(state.draft),preferences:state.draft.preferences,generatedBy:state.draft.generatedBy,illustrationAfter:state.draft.illustrationAfter,coverPrompt:state.draft.coverPrompt,illustrationPrompt:state.draft.illustrationPrompt,titleCandidates:state.draft.titleCandidates,writingReview:state.draft.writingReview,cover:await packAsset(state.draft.cover),illustration:await packAsset(state.draft.illustration),...(state.draft.verbatim?{verbatim:true}:{}),...(state.draft.extraIllustrations?{extraIllustrations:await Promise.all(state.draft.extraIllustrations.map(async picture=>({...picture,asset:await packAsset(picture.asset)})))}:{}),headerAnimation:await packAsset(state.draft.headerAnimation)}:null;
  return normalizeSavedSnapshot({schemaVersion:1,input:state.input,brief:state.brief,sources:state.sources,imageMaterials:await packMaterialImages(state.imageMaterials||[]),autoMetadata:state.autoMetadata,preferences:state.preferences,draft,draftCurrent:state.inputVersion===state.appliedVersion,includeIllustration:state.includeIllustration,variant:state.variant,history:state.history});
}
function unpackAsset(asset){if(!asset)return null;const{base64,...rest}=asset;return{...rest,...(asset.images?{images:asset.images.map(unpackAsset)}:{}),blob:new Blob([fromBase64(base64)],{type:asset.mime})};}
export function restoreSavedSnapshot(value,revision){
  const snapshot=normalizeSavedSnapshot(value),raw=snapshot.draft;
  const draft=raw?{...raw,...moveIllustration(createDraft(raw,revision),raw.illustrationAfter),preferences:raw.preferences,generatedBy:raw.generatedBy,coverPrompt:raw.coverPrompt,illustrationPrompt:raw.illustrationPrompt,revision,cover:unpackAsset(raw.cover),illustration:unpackAsset(raw.illustration),...(raw.extraIllustrations?{extraIllustrations:raw.extraIllustrations.map(picture=>({...picture,asset:unpackAsset(picture.asset)}))}:{}),headerAnimation:unpackAsset(raw.headerAnimation)}:null;
  return{...snapshot,draft,imageMaterials:unpackMaterialImages(snapshot.imageMaterials)};
}
