import { createDraft, EMPTY_INPUT, moveIllustration, parseBody,articlePictures } from './draft.js';
import { DEFAULT_CONFIG, DEFAULT_PREFERENCES, normalizeConfig, normalizePreferences, requireConfig } from './settings.js';
import { animationInstruction, normalizeHeaderLines,normalizeCarouselConfig, withoutAnimationNotes } from './animation.js';
import {serializeSavedSnapshot,restoreSavedSnapshot,draftName} from './saved-drafts.js';
import { MAX_MATERIAL_BYTES, MAX_MATERIAL_IMAGES } from './material-images.js';

/** One editor per plugin instance, independent of the active DSH conversation. */
export function createWorkbench({ renderArtwork, readArtworkFile, renderAnimation, generateArticle, generateImage, readSources, loadConfig, loadDshDefault, persistConfig, testModel, draftStorage, config = DEFAULT_CONFIG, preferences = DEFAULT_PREFERENCES, persistSettings = () => {} }) {
  let state = {
    input: EMPTY_INPUT, inputVersion: 0, appliedVersion: -1, draft: null,
    config: normalizeConfig(config), preferences: normalizePreferences(preferences),
    busy: false, photoBusy: null, sourceBusy: false, activity: null, variant: 0, includeIllustration: true,
    configLoading: false, configLoadIssue:null,configSaving: false, configTesting: false, connectionResult: null, dshDefault: null, artworkErrors: {}, notices: [], feedback: null, error: null, history: [], resultEdit: null, brief: '', sources: [], progress: null, animationRequested: false,
    draftEntries:[],draftSaving:false,draftLoading:false,draftLibraryLoading:false,draftLibraryLoaded:false,draftLibraryIssue:null,draftError:null,savedDraftId:null,savedDraftRevision:null,savedDraftName:'',savedDraftAt:null,contentRevision:0,lastSavedContentRevision:0,
    editUndoCount:0,editRedoCount:0,imageMaterials:[],autoMetadata:{title:false,summary:false},
  };
  let activeGeneration = null, activePhoto = null, activeSources = null, nextRevision = 0, configRevision = 0, nextEditSession = 0, activeRestore = null, closed = false;
  const listeners = new Set();
  const contentKeys=['input','brief','sources','imageMaterials','autoMetadata','preferences','draft','includeIllustration','variant','history'];
  const update = patch => { if (closed) return; const changed=contentKeys.some(key=>Object.hasOwn(patch,key)&&patch[key]!==state[key]);state = { ...state, ...patch,contentRevision:state.contentRevision+(changed?1:0) }; listeners.forEach(listener => listener()); };
  let libraryRevision=0;
  let activeLibrary=null;
  const connectionIssue=error=>({status:Number.isInteger(error?.status)?error.status:null,code:['authentication','network','timeout'].includes(error?.code)?error.code:'unavailable'});
  const draftLocked=()=>state.draftSaving||state.draftLoading||state.busy||state.photoBusy||state.sourceBusy||state.resultEdit;
  const hasWork=()=>!!state.draft||!!state.brief.trim()||state.sources.length>0||state.imageMaterials.length>0||Object.values(state.input).some(value=>value.trim());
  const hasUnsavedWork=()=>hasWork()&&(state.contentRevision!==state.lastSavedContentRevision||!!state.resultEdit);
  const mergeEntry=entry=>[entry,...state.draftEntries.filter(item=>item.id!==entry.id)].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  const beginProgress = steps => update({progress:{steps,stage:steps[0],completed:[],startedAt:Date.now(),stageStartedAt:Date.now(),detail:null}});
  const stage = (key,detail=null) => {const p=state.progress;if(!p)return;update({progress:{...p,steps:p.steps.includes(key)?p.steps:[...p.steps,key],stage:key,stageStartedAt:p.stage===key?p.stageStartedAt:Date.now(),completed:p.stage===key?p.completed:[...new Set([...p.completed,p.stage])],detail}});};
  const cancel = () => { activeGeneration?.abort(); activePhoto?.abort(); activeSources?.abort(); activeGeneration = activePhoto = activeSources = null; };
  const current = () => state.draft !== null && state.inputVersion === state.appliedVersion && !state.busy && !state.resultEdit && !state.sourceBusy && !state.draftLoading;
  const bump = (draft, patch) => ({ ...draft, ...patch, revision: ++nextRevision });
  const changeInput = input => { cancel(); update({ input, inputVersion: state.inputVersion + 1, busy: false, photoBusy: null, sourceBusy: false, activity: null, notices: [], feedback: null, error: null }); };
  const persist = () => { try { persistSettings(state.config, state.preferences); } catch { update({ feedback: { key: 'settingsMemoryOnly' } }); } };
  const retainPlacement = (draft, previous) => {
    if (!previous) return { draft, reset: false };
    let extraReset=false;
    if(previous.extraIllustrations?.length)draft={...draft,extraIllustrations:previous.extraIllustrations.map(picture=>{if(picture.after===null||previous.body===draft.body)return picture;const anchor=previous.blocks.find(block=>block.id===picture.after),matches=anchor?draft.blocks.filter(block=>block.type===anchor.type&&block.lines.join('\n')===anchor.lines.join('\n')):[];if(matches.length!==1)extraReset=true;return{...picture,after:matches.length===1?matches[0].id:null};})};
    if (previous.body === draft.body || previous.illustrationAfter === null) return { draft: moveIllustration(draft, previous.illustrationAfter), reset: extraReset };
    const anchor = previous.blocks.find(x => x.id === previous.illustrationAfter);
    const matches = anchor ? draft.blocks.filter(x => x.type === 'paragraph' && x.lines.join('\n') === anchor.lines.join('\n')) : [];
    return matches.length === 1 ? { draft: moveIllustration(draft, matches[0].id), reset: extraReset } : { draft, reset: state.includeIllustration||extraReset };
  };
  const pictureError = error => { let message = error instanceof Error ? error.message : '图片处理失败。'; for (const secret of [state.config.token, state.config.imageToken, state.config.imageGatewayToken]) if (secret) message = message.replaceAll(secret, '[已隐藏]'); return message.replace(/[\u0000-\u001f]/g,' ').slice(0,400); };
  let editPast=[],editFuture=[],editGroup=null,editTime=0;
  const clearEditHistory=()=>{editPast=[];editFuture=[];editGroup=null;editTime=0;};
  const commitEdit=(next,group=null)=>{
    const now=Date.now();if(!group||group!==editGroup||now-editTime>700){editPast.push(state.resultEdit);if(editPast.length>60)editPast.shift();}
    editGroup=group;editTime=now;editFuture=[];update({resultEdit:next,editUndoCount:editPast.length,editRedoCount:0});
  };
  const replayEdit=redo=>{
    if(!state.resultEdit)return;
    if(activePhoto||state.activity==='animation'&&activeGeneration){activePhoto?.abort();activePhoto=null;activeGeneration?.abort();activeGeneration=null;update({photoBusy:null,busy:false,activity:null,error:null});return;}
    if(state.busy)return;const from=redo?editFuture:editPast,to=redo?editPast:editFuture;if(!from.length)return;to.push(state.resultEdit);const previous=from.pop();editGroup=null;
    update({resultEdit:{...previous,sessionId:state.resultEdit.sessionId,artworkRevision:state.resultEdit.artworkRevision+1},editUndoCount:editPast.length,editRedoCount:editFuture.length,error:null,feedback:null});
  };
  const runGeneration = async (instruction = '', localOnly = false, verbatim = false) => {
    if (closed || state.busy || state.photoBusy || state.resultEdit || state.sourceBusy || state.draftLoading || state.configSaving || !localOnly&&(state.configLoading||state.configLoadIssue||state.configTesting) || instruction && !current()) return;
    if (verbatim && !state.draft) return;
    let draft;
    const materials = state.sources.filter(x => x.text);
    const original = { ...state.input, title: state.autoMetadata.title ? '' : state.input.title, summary: state.autoMetadata.summary ? '' : state.input.summary };
    // W54: 只排版（verbatim）只以已确认成稿为内容源，不从左侧拉入新的图片素材。
    const imageMaterials = verbatim ? [] : state.imageMaterials;
    const imageNotes = imageMaterials.map(item => item.caption.trim()).filter(Boolean).join('\n\n');
    const sourceInput = { ...original, body: original.body.trim() || (materials.length ? materials.map(x => `${x.title}\n\n${x.text}`).join('\n\n') : '') || imageNotes || (!localOnly ? state.brief || (imageMaterials.length && state.preferences.visualReference ? '根据图片素材创作文章' : '') : '') };
    const useAI = !localOnly;
    try {
      const ownPictures = state.draft?.extraIllustrations?.filter(item => !item.id.startsWith('photo-material-')).length || 0;
      if (ownPictures + imageMaterials.filter(item => item.useInArticle).length + (state.includeIllustration ? 1 : 0) > 12) throw new Error('正文图片超过 12 张，请减少素材配图或已有插图。');
      // W54: verbatim 不走 createDraft 的标题/摘要派生与字段归一，已确认字段原样保留。
      draft = verbatim ? { ...state.draft, revision: ++nextRevision } : createDraft(instruction ? state.draft : sourceInput, ++nextRevision);
      if (useAI) {
        // W55: 用户未配置文字 Token 时，允许回退到 Host 解析出的 DSH 配置模型。
        try { requireConfig(state.config, false, true); } catch (error) { if (state.dshDefault?.available !== true) throw error; }
        if (!generateArticle) throw new Error('AI 服务尚未连接。');
      }
      if (!localOnly && state.preferences.imageMode === 'ai') requireConfig(state.config, true, true);
    } catch (error) {
      update(error.message === 'empty-body' || error instanceof RangeError ? { notices: [error instanceof RangeError ? 'bodyTooLong' : 'bodyRequired'], error: null } : { error: error.message }); return;
    }
    const previous = state.draft, controller = new AbortController();
    const { inputVersion, includeIllustration, variant, config, history } = state;
    const preferences = { ...state.preferences, mode: useAI ? 'ai' : 'local', ...(localOnly ? { imageMode: 'template' } : {}) };
    activeGeneration = controller;
    // Schedule template work in a microtask, so input edits can invalidate it immediately.
    update({ busy: true, activity: instruction ? 'refine' : useAI ? 'ai' : 'local', notices: [], feedback: null, error: null });
    beginProgress([...(useAI?['review']:[]),'layout',...(preferences.imageMode==='ai'?['cover',...(includeIllustration?['illustration']:[])]:['artwork'])]);
    try {
      let animationLines=null;
      if (useAI) {
        const output = await generateArticle({ config, dshDefaultAvailable: state.dshDefault?.available === true, input: instruction ? { title: previous.title, author: previous.author, summary: state.autoMetadata.summary ? '' : previous.summary, body: previous.body } : { ...original, body: original.body.trim() ? original.body : state.brief || materials[0]?.title || imageNotes || '' }, preferences, instruction, history, brief: state.brief, sources: materials, imageMaterials, signal: controller.signal });
        if (closed || activeGeneration !== controller) return;
        const source = instruction ? { ...output, author: previous.author } : { ...output, ...Object.fromEntries(['title','summary'].filter(key => original[key].trim()).map(key => [key, original[key]])), author: original.author };
        draft = { ...createDraft(source, draft.revision), coverPrompt: output.coverPrompt, illustrationPrompt: output.illustrationPrompt, ...(output.titleCandidates ? {titleCandidates:output.titleCandidates} : {}), ...(output.writingReview ? {writingReview:output.writingReview} : {}) };
        animationLines=output.headerAnimation?.lines||null;
      }
      stage('layout');
      draft = { ...draft, schemaVersion: 2, preferences, generatedBy: useAI ? 'ai' : 'local', ...(verbatim ? { verbatim: true } : {}), ...(previous?.headerAnimation?{headerAnimation:previous.headerAnimation}:{}) };
      const retained = retainPlacement(draft, previous); draft = retained.draft;
      const oldExtras = draft.extraIllustrations || [];
      draft.extraIllustrations = [...oldExtras.filter(item => !item.id.startsWith('photo-material-')), ...imageMaterials.filter(item => item.useInArticle).map((item, index) => {
        const id = `photo-${item.id}`, existing = oldExtras.find(picture => picture.id === id);
        const paragraphs = draft.blocks.filter(block => block.type === 'paragraph');
        return { id, asset: item.asset, after: existing ? existing.after : paragraphs[Math.min(index, paragraphs.length - 1)]?.id || null };
      })];
      const fallbacks = [], artworkErrors = {};
      const make = kind => {
        const saved = previous?.[kind];
        if (saved?.source === 'upload') return Promise.resolve(saved);
        return Promise.resolve().then(async () => {
          if (preferences.imageMode === 'ai' && generateImage) {
            try { return await generateImage({ kind, draft, config, preferences, signal: controller.signal }); }
            catch (error) { if (controller.signal.aborted) throw error; fallbacks.push(`${kind}Fallback`); artworkErrors[kind] = pictureError(error); }
          }
          return renderArtwork({ kind, title: draft.title, variant, preferences, signal: controller.signal });
        });
      };
      let cover, illustration;
      if (preferences.imageMode === 'ai') {
        // Avoid bursting two paid image requests against the same provider.
        stage('cover');[cover] = await Promise.allSettled([make('cover')]);
        if (closed || activeGeneration !== controller) return;
        if(includeIllustration)stage('illustration');[illustration] = await Promise.allSettled([includeIllustration ? make('illustration') : Promise.resolve(null)]);
      } else {stage('artwork');[cover, illustration] = await Promise.allSettled([make('cover'), includeIllustration ? make('illustration') : Promise.resolve(null)]);}
      if (closed || activeGeneration !== controller) return;
      if(animationLines){
        if(!renderAnimation)throw new Error('轮播动图功能尚未载入。');stage('animation');
        draft.headerAnimation=await renderAnimation({lines:normalizeHeaderLines(animationLines),signal:controller.signal,onProgress:detail=>{if(activeGeneration===controller)stage('animation',detail);}});
        if(closed||activeGeneration!==controller)return;
      }
      stage('done');
      activeGeneration = null;
      const notices = retained.reset && illustration.status === 'fulfilled' && illustration.value ? ['placementReset'] : [];
      for (const [kind, result] of [['cover',cover],['illustration',illustration]]) {
        if (result.status === 'rejected') { notices.push(`${kind}Failed`); artworkErrors[kind] = pictureError(result.reason); }
        else if (fallbacks.includes(`${kind}Fallback`)) notices.push(`${kind}Fallback`);
      }
      // W54: verbatim 不改 appliedVersion（成稿不是左侧素材的产物，主按钮保持「重新生成」语义）；标题/摘要按已确认值处理，不再标记为自动派生。
      update({ draft: { ...draft, cover: cover.value ?? null, illustration: illustration.value ?? null }, input:{...state.input,title:draft.title,summary:draft.summary},autoMetadata:verbatim?{title:false,summary:false}:{title:instruction?state.autoMetadata.title:!original.title.trim(),summary:instruction?state.autoMetadata.summary:!original.summary.trim()}, busy: false, activity: null, appliedVersion: verbatim ? state.appliedVersion : inputVersion, notices, artworkErrors,
        history: instruction ? [...history, { role: 'user', text: instruction }, { role: 'assistant', text: '已更新成稿，请核对事实与配图。', revision: draft.revision }].slice(-16) : [],
      });
    } catch (error) {
      if (activeGeneration !== controller || closed) return;
      activeGeneration = null; update({ busy: false, activity: null, error: error.message || '生成失败，请重试。' });
    }
  };
  const applyAnimation = async (value,instruction='') => {
    const editing=state.resultEdit;
    if(closed||state.busy||state.photoBusy||state.sourceBusy||(!editing&&!current()))return;
    let checked;try{checked=normalizeCarouselConfig(value);if(!renderAnimation)throw new Error('轮播动图功能尚未载入。');}catch(error){update({error:error.message});return;}
    const controller=new AbortController();activeGeneration=controller;const previous=state.draft,session=editing?.sessionId;
    update({busy:true,activity:'animation',error:null,feedback:null});beginProgress(['animation']);
    try{
      const asset=await renderAnimation({...checked,signal:controller.signal,onProgress:detail=>{if(activeGeneration===controller)stage('animation',detail);}});
      if(closed||activeGeneration!==controller||editing&&state.resultEdit?.sessionId!==session)return;
      activeGeneration=null;stage('done');
      let draft=previous;
      if(!editing){const clean=withoutAnimationNotes(previous),retained=retainPlacement(createDraft(clean,previous.revision),previous);draft=bump({...previous,...retained.draft},{headerAnimation:asset,cover:previous.cover,illustration:previous.illustration});}
      if(editing)commitEdit({...state.resultEdit,headerAnimation:asset});
      update({...(!editing?{draft}:{}),busy:false,activity:null,animationRequested:false,feedback:{key:'animationSaved'},...(instruction?{history:[...state.history,{role:'user',text:instruction},{role:'assistant',text:`已生成${checked.mode==='images'?checked.images.length+' 张图片':checked.lines.length+' 句话'}的轮播 GIF，位于标题与作者下方。可下载后上传到公众号。`,kind:'animation',revision:draft.revision}].slice(-16)}:{})});
    }catch(error){if(!closed&&activeGeneration===controller){activeGeneration=null;update({busy:false,activity:null,error:error.message||'轮播动图生成失败，原稿已保留。'});}}
  };
  const replacePhoto = async (kind, file, useAI = false) => {
    const editing = state.resultEdit;
    if (closed || state.busy || state.photoBusy || (!editing && !current()) || !['cover','illustration'].includes(kind)) return;
    let draft;
    try {
      draft = editing ? { ...state.draft, ...editing, blocks: parseBody(editing.body) } : state.draft;
      if (useAI) requireConfig(state.config, true, true);
    } catch(error) { update({ error: error.message }); return; }
    const controller = new AbortController(); activePhoto = controller;
    const previous = draft[kind], session = editing?.sessionId;
    const variantBase=editing?.variant??state.variant,variant = kind === 'illustration' && !file && previous ? (variantBase + 1) % 3 : variantBase;
    update({ photoBusy: kind, feedback: null, error: null });
    try {
      const { signal } = controller;
      const asset = file ? await readArtworkFile(file, { signal }) : useAI ? await generateImage({ kind, draft, config: state.config, preferences: state.preferences, signal }) : await renderArtwork({ kind, title: draft.title, variant, preferences: state.preferences, signal });
      if (closed || activePhoto !== controller || editing && state.resultEdit?.sessionId !== session) return;
      const target = editing ? state.resultEdit : state;
      const artworkErrors = { ...target.artworkErrors }; delete artworkErrors[kind];
      const notices = target.notices.filter(key => ![`${kind}Failed`,`${kind}Fallback`].includes(key));
      if(editing)commitEdit({...state.resultEdit,[kind]:asset,variant,artworkRevision:state.resultEdit.artworkRevision+1,artworkErrors,notices,...(kind==='illustration'?{includeIllustration:true}:{})});
      update({ ...(!editing ? { draft: bump(state.draft, { [kind]: asset }),variant, artworkErrors, notices, ...(kind === 'illustration' ? { includeIllustration: true } : {}) }:{}),feedback: { key: file ? 'photoReplaced' : useAI ? 'aiPhotoGenerated' : 'photoGenerated' } });
    } catch (error) {
      if (!closed && activePhoto === controller) {
        const target = editing ? state.resultEdit : state;
        const artworkErrors = { ...target.artworkErrors, [kind]: pictureError(error) };
        update({ ...(editing ? { resultEdit: { ...state.resultEdit, artworkErrors } } : { artworkErrors }), error: useAI ? pictureError(error) : null, feedback: { key: file ? 'badImage' : `${kind}Failed`, error: true } });
      }
    } finally { if (activePhoto === controller) { activePhoto = null; update({ photoBusy: null }); } }
  };
  const uploadPhotos=async(files,replaceId=null)=>{
    const editing=state.resultEdit;if(closed||state.busy||state.photoBusy||(!editing&&!current())||!files?.length)return;
    const base=editing?{...state.draft,...editing}:state.draft;
    if(!replaceId&&articlePictures(base).length+files.length>12){update({error:'每篇最多 12 张正文图，请减少图片后再上传。'});return;}
    const controller=new AbortController();activePhoto=controller;const session=editing?.sessionId;update({photoBusy:'upload',error:null,feedback:null});
    try{
      const assets=[];for(const file of files)assets.push(await readArtworkFile(file,{signal:controller.signal}));
      if(closed||activePhoto!==controller||editing&&state.resultEdit?.sessionId!==session)return;
      const target=editing?state.resultEdit:state.draft;let primary=target.illustration,extras=[...(target.extraIllustrations||[])];
      if(replaceId)extras=extras.map(picture=>picture.id===replaceId?{...picture,asset:assets[0]}:picture);
      else for(const asset of assets){if(!primary)primary=asset;else extras.push({id:`photo-${crypto.randomUUID()}`,asset,after:null});}
      const patch={illustration:primary,extraIllustrations:extras};if(editing)commitEdit({...target,...patch,includeIllustration:!!primary,artworkRevision:target.artworkRevision+1});else update({draft:bump(target,patch),includeIllustration:!!primary});update({feedback:{key:'photoReplaced'}});
    }catch(error){if(!closed&&activePhoto===controller)update({error:pictureError(error)});}finally{if(activePhoto===controller){activePhoto=null;update({photoBusy:null});}}
  };
  const uploadMaterials = async files => {
    if (closed || state.busy || state.photoBusy || state.sourceBusy || state.resultEdit || state.draftLoading || !files?.length) return;
    if (state.imageMaterials.length + files.length > MAX_MATERIAL_IMAGES) { update({error:'图片素材最多 8 张。'}); return; }
    const controller = new AbortController(); activePhoto = controller;
    update({photoBusy:'materials',error:null});
    try {
      const images = [];
      for (const file of files) images.push(await readArtworkFile(file,{signal:controller.signal}));
      if (closed || activePhoto !== controller) return;
      if ([...state.imageMaterials.map(item=>item.asset),...images].reduce((total,asset)=>total+asset.blob.size,0)>MAX_MATERIAL_BYTES) throw new Error('图片素材合计不能超过 16 MiB。');
      update({imageMaterials:[...state.imageMaterials,...images.map(asset=>({id:`material-${crypto.randomUUID()}`,asset,caption:'',useInArticle:true}))],inputVersion:state.inputVersion+1,feedback:{key:'materialsUploaded'}});
    } catch(error) { if(!closed&&activePhoto===controller)update({error:pictureError(error)}); }
    finally { if(activePhoto===controller){activePhoto=null;update({photoBusy:null});} }
  };
  return {
    getSnapshot: () => state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    hasUnsavedWork,
    async refreshDrafts(){
      if(!draftStorage||state.draftLibraryLoading)return;const version=libraryRevision,controller=new AbortController();activeLibrary=controller;update({draftLibraryLoading:true});
      try{const entries=await draftStorage.list({signal:controller.signal});if(!closed&&version===libraryRevision&&activeLibrary===controller)update({draftEntries:entries,draftLibraryLoaded:true,draftLibraryIssue:null});}catch(error){if(!closed&&activeLibrary===controller&&!controller.signal.aborted)update({draftLibraryIssue:connectionIssue(error)});}finally{if(activeLibrary===controller){activeLibrary=null;update({draftLibraryLoading:false});}}
    },
    async saveDraft({asNew=false}={}){
      if(!draftStorage||draftLocked())return false;
      if(!hasWork()){update({draftError:'请先填写素材、主题或生成成稿再保存。'});return false;}
      const captured=state,version=state.contentRevision;update({draftSaving:true,draftError:null});
      try{
        const snapshot=await serializeSavedSnapshot(captured),name=draftName((!asNew&&captured.savedDraftName)||Array.from(captured.draft?.title||captured.input.title||captured.brief||'未命名草稿').slice(0,80).join(''));
        const entry=await draftStorage.save({id:asNew?null:captured.savedDraftId,name,expectedRevision:asNew?null:captured.savedDraftRevision,snapshot});
        if(closed)return false;libraryRevision++;update({draftEntries:mergeEntry(entry),savedDraftId:entry.id,savedDraftRevision:entry.revision,savedDraftName:entry.name,savedDraftAt:entry.updatedAt,lastSavedContentRevision:version,feedback:{key:'draftSaved'}});return true;
      }catch(error){update({draftError:error.message||'草稿保存失败，当前内容与旧存档已保留。'});return false;}finally{update({draftSaving:false});}
    },
    async openDraft(id,{discardChanges=false}={}){
      if(!draftStorage||draftLocked())return false;if(hasUnsavedWork()&&!discardChanges)return false;
      const version=state.contentRevision;update({draftLoading:true,draftError:null});
      try{
        const record=await draftStorage.get(id);if(closed)return false;
        if(state.contentRevision!==version)throw new Error('读取草稿期间有新的修改，当前内容已保留，请重新打开。');
        const restored=restoreSavedSnapshot(record.snapshot,++nextRevision),inputVersion=state.inputVersion+1;
        cancel();update({input:restored.input,brief:restored.brief,sources:restored.sources,imageMaterials:restored.imageMaterials,autoMetadata:restored.autoMetadata,preferences:restored.preferences,draft:restored.draft,includeIllustration:restored.includeIllustration,variant:restored.variant,history:restored.history,inputVersion,appliedVersion:restored.draftCurrent?inputVersion:-1,resultEdit:null,busy:false,photoBusy:null,sourceBusy:false,activity:null,progress:null,notices:[],artworkErrors:{},error:null,savedDraftId:record.id,savedDraftRevision:record.revision,savedDraftName:record.name,savedDraftAt:record.updatedAt,lastSavedContentRevision:state.contentRevision+1,feedback:{key:'draftOpened'}});persist();return true;
      }catch(error){update({draftError:error.message||'草稿打开失败，当前内容已保留。'});return false;}finally{update({draftLoading:false});}
    },
    async renameDraft(id,name,expectedRevision){
      if(!draftStorage||state.draftSaving||state.draftLoading)return false;update({draftSaving:true,draftError:null});
      try{const entry=await draftStorage.rename({id,name:draftName(name),expectedRevision});if(closed)return false;libraryRevision++;update({draftEntries:mergeEntry(entry),...(state.savedDraftId===id?{savedDraftName:entry.name,savedDraftRevision:entry.revision,savedDraftAt:entry.updatedAt}:{})});return true;}catch(error){update({draftError:error.message||'草稿重命名失败。'});return false;}finally{update({draftSaving:false});}
    },
    async deleteDraft(id,expectedRevision){
      if(!draftStorage||state.draftSaving||state.draftLoading)return false;update({draftSaving:true,draftError:null});
      try{await draftStorage.delete({id,expectedRevision});if(closed)return false;libraryRevision++;update({draftEntries:state.draftEntries.filter(item=>item.id!==id),...(state.savedDraftId===id?{savedDraftId:null,savedDraftRevision:null,savedDraftName:'',savedDraftAt:null,lastSavedContentRevision:-1}:{}),feedback:{key:'draftDeleted'}});return true;}catch(error){update({draftError:error.message||'草稿删除失败，原草稿已保留。'});return false;}finally{update({draftSaving:false});}
    },
    edit(field, value) { if (state.resultEdit || !Object.hasOwn(EMPTY_INPUT, field) || state.input[field] === value) return; changeInput({ ...state.input, [field]: value }); if(['title','summary'].includes(field))update({autoMetadata:{...state.autoMetadata,[field]:false}}); },
    loadExample(input) { if (state.resultEdit || state.brief.trim() || state.sources.length || state.imageMaterials.length || Object.values(state.input).some(value => value.trim())) return false; changeInput({ ...input }); return true; },
    uploadMaterials,
    editMaterial(id,patch) {
      if(state.resultEdit||state.draftLoading)return;
      const item=state.imageMaterials.find(item=>item.id===id);if(!item||typeof patch.caption==='string'&&patch.caption.length>500)return;
      cancel();update({imageMaterials:state.imageMaterials.map(item=>item.id===id?{...item,...(typeof patch.caption==='string'?{caption:patch.caption}:{}),...(typeof patch.useInArticle==='boolean'?{useInArticle:patch.useInArticle}:{})}:item),inputVersion:state.inputVersion+1,busy:false,photoBusy:null,sourceBusy:false,activity:null,error:null});
    },
    removeMaterial(id) { if(state.resultEdit||state.draftLoading)return;cancel();update({imageMaterials:state.imageMaterials.filter(item=>item.id!==id),inputVersion:state.inputVersion+1,busy:false,photoBusy:null,sourceBusy:false,activity:null,error:null}); },
    async applyTitle(value) {
      if(!current()||state.photoBusy)return false;const title=value.trim();if(!title||title.length>2000||/[\r\n]/.test(title)){update({error:'请填写有效标题。'});return false;}
      const controller=new AbortController();activePhoto=controller;const previous=state.draft;update({photoBusy:'title',error:null});
      try {
        const cover=previous.cover?.source==='template'?await renderArtwork({kind:'cover',title,preferences:state.preferences,signal:controller.signal}):previous.cover;
        if(closed||activePhoto!==controller)return false;
        const version=state.inputVersion+1;update({draft:bump(previous,{title,cover}),input:{...state.input,title},autoMetadata:{...state.autoMetadata,title:false},inputVersion:version,appliedVersion:version,feedback:{key:'titleApplied'}});return true;
      } catch(error) { if(activePhoto===controller)update({error:pictureError(error)});return false; }
      finally { if(activePhoto===controller){activePhoto=null;update({photoBusy:null});} }
    },
    setBrief(brief) { if (state.resultEdit || brief.length > 4000) return; cancel(); update({ brief, inputVersion: state.inputVersion + 1, busy: false, photoBusy: null, sourceBusy: false, activity: null, error: null }); },
    async readSources(values) {
      if (state.resultEdit || state.sourceBusy || !readSources) return;
      const urls = values.split(/\s+/).filter(Boolean);
      if (!urls.length || urls.length + state.sources.length > 4) { update({ error: '最多读取 4 个素材链接，请移除部分来源后再试。' }); return; }
      cancel(); const controller = new AbortController(); activeSources = controller;
      update({ sourceBusy: true, busy: false, photoBusy: null, activity: null, inputVersion: state.inputVersion + 1, error: null, feedback: null });
      try {
        const result = await readSources({ urls, signal: controller.signal });
        if (closed || activeSources !== controller) return;
        activeSources = null;
        const all = [...state.sources];
        for (const source of result.sources) { const index = all.findIndex(x => x.url === source.url); if (index >= 0) all[index] = source; else all.push(source); }
        update({ sources: all, sourceBusy: false, feedback: { key: 'sourcesRead' } });
      } catch(error) { if (activeSources !== controller || closed) return; activeSources = null; update({ sourceBusy: false, error: error.message || '素材读取失败，请重试。' }); }
    },
    removeSource(url) { if (state.resultEdit) return; cancel(); update({ sources: state.sources.filter(x => x.url !== url), inputVersion: state.inputVersion + 1, busy: false, photoBusy: null, sourceBusy: false, activity: null, error: null }); },
    setPreferences(patch) { if (state.resultEdit) return; cancel(); update({ preferences: normalizePreferences({ ...state.preferences, ...patch }), inputVersion: state.inputVersion + 1, busy: false, photoBusy: null, sourceBusy: false, activity: null, feedback: null, error: null }); persist(); },
    // W55: 探测 DSH 自身配置的文字模型（只读，失败静默——回退手动配置）。
    async refreshDshDefault() {
      if (!loadDshDefault) return;
      try { const data = await loadDshDefault({}); if (!closed) update({ dshDefault: data && typeof data.available === 'boolean' ? data : null }); }
      catch { if (!closed) update({ dshDefault: null }); }
    },
    async restoreConfig() {
      if (!loadConfig || state.configSaving) return;
      activeRestore?.abort();
      const controller = new AbortController(), revision = configRevision; activeRestore = controller;
      update({ configLoading: true });
      try {
        const saved = normalizeConfig(await loadConfig({ signal: controller.signal }));
        if (closed || activeRestore !== controller || configRevision !== revision) return;
        update({ config: normalizeConfig({ ...saved, token: state.config.token || saved.token, imageToken: state.config.imageToken || saved.imageToken }),configLoadIssue:null });
        persist();
      } catch (error) { if (!closed && activeRestore === controller && configRevision === revision && !controller.signal.aborted) update({ configLoadIssue:connectionIssue(error) }); }
      finally { if (activeRestore === controller) { activeRestore = null; update({ configLoading: false }); } }
    },
    async saveConfig(value, options = {}) {
      if (state.configSaving || state.configTesting) return false;
      let candidate;
      try { candidate = normalizeConfig({ ...value, token: value.token?.trim() || state.config.token, imageToken: options.useTextTokenForImages ? '' : value.imageToken?.trim() || state.config.imageToken }); }
      catch (error) { update({ error: error.message }); return false; }
      configRevision++; activeRestore?.abort(); activeRestore = null;
      update({ configSaving: true, configLoading: false, connectionResult: null, error: null });
      try {
        const config = persistConfig ? normalizeConfig(await persistConfig({ config: candidate, useTextTokenForImages: options.useTextTokenForImages === true })) : candidate;
        if (closed) return false;
        cancel(); update({ config,configLoadIssue:null, inputVersion: state.inputVersion + 1, busy: false, photoBusy: null, sourceBusy: false, activity: null, error: null, feedback: { key: 'settingsSaved' } });
        persist(); return true;
      } catch (error) { if (!closed) update({ error: error.message || 'API 配置保存失败，已有 Token 未被改动。' }); return false; }
      finally { update({ configSaving: false }); }
    },
    async testConnection() {
      if (state.configSaving || state.configTesting || !testModel) return false;
      try { requireConfig(state.config, false, true); } catch (error) { if (state.dshDefault?.available !== true) { update({ error: error.message }); return false; } }
      update({ configTesting: true, connectionResult: null, error: null });
      try {
        const result = await testModel({ config: state.config, dshDefaultAvailable: state.dshDefault?.available === true });
        if (closed) return false;
        if (!result?.connected || typeof result.model !== 'string' || !Number.isFinite(result.latencyMs)) throw new Error('模型连接测试没有返回有效结果。');
        update({ connectionResult: result }); return true;
      } catch (error) { if (!closed) update({ error: error.message || '模型连接测试失败。' }); return false; }
      finally { update({ configTesting: false }); }
    },
    generate: () => runGeneration(),
    formatOriginal: () => runGeneration('', true),
    layoutOnly: () => runGeneration('', true, true),
    refine: async instruction => {
      if(!instruction.trim()||instruction.length>4000||!current()||state.photoBusy)return;
      const command=animationInstruction(instruction,{history:state.history,draft:state.draft});
      if(!command)return runGeneration(instruction.trim());
      if(command.remove){const draft=bump(state.draft,{headerAnimation:null});update({draft,feedback:{key:'animationRemoved'},history:[...state.history,{role:'user',text:instruction},{role:'assistant',kind:'animation',text:'已移除标题下方轮播动图。',revision:draft.revision}].slice(-16)});return;}
      if(command.carousel)return applyAnimation(command.carousel,instruction);
      if(!command.lines){update({animationRequested:true,carouselRequestedMode:command.needsImages?'images':'text',feedback:{key:'animationNeedsLines'},history:[...state.history,{role:'user',text:instruction},{role:'assistant',kind:'animation',text:command.needsImages?'请在“标题下方轮播动图”切换图片模式，上传 2–8 张图片后生成。':'请在“标题下方轮播动图”填写至少两句话，再生成 GIF；可添加至 8 句。'}].slice(-16)});return;}
      return applyAnimation({lines:command.lines,style:command.style},instruction);
    },
    applyAnimation,
    removeAnimation(){if(state.busy||state.photoBusy)return;if(state.resultEdit){commitEdit({...state.resultEdit,headerAnimation:null});update({feedback:{key:'animationRemoved'}});}else if(current())update({draft:bump(state.draft,{headerAnimation:null}),feedback:{key:'animationRemoved'}});},
    cancel() { cancel(); update({ busy: false, photoBusy: null, sourceBusy: false, activity: null, feedback: { key: 'requestCancelled' } }); },
    beginResultEdit() {
      if (!current() || state.photoBusy) return;
      clearEditHistory();
      update({ resultEdit: { ...Object.fromEntries(Object.keys(EMPTY_INPUT).map(key=>[key,state.draft[key]])), cover: state.draft.cover, illustration: state.draft.illustration,extraIllustrations:state.draft.extraIllustrations||[],variant:state.variant, headerAnimation: state.draft.headerAnimation, illustrationAfter: state.draft.illustrationAfter, includeIllustration: state.includeIllustration, notices: [...state.notices], artworkErrors: { ...state.artworkErrors }, sessionId: ++nextEditSession, artworkRevision: 0 },editUndoCount:0,editRedoCount:0, feedback: null, error: null });
    },
    undoEdit:()=>replayEdit(false),redoEdit:()=>replayEdit(true),
    captureEditCaret(caret){if(state.resultEdit&&caret&&!state.busy&&!state.photoBusy)update({resultEdit:{...state.resultEdit,caret}});},
    editResult(field, value) {
      if (!state.resultEdit || state.busy || state.photoBusy || !Object.hasOwn(EMPTY_INPUT, field)) return;
      if(state.resultEdit[field]===value)return;
      let resultEdit = { ...state.resultEdit, [field]: value };
      if (field === 'body') {
        try { const old = { ...state.resultEdit, blocks: parseBody(state.resultEdit.body) },retained=retainPlacement(createDraft(resultEdit,0),old).draft;resultEdit.illustrationAfter=retained.illustrationAfter;resultEdit.extraIllustrations=retained.extraIllustrations||[]; } catch {}
      }
      commitEdit(resultEdit,`field:${field}`);
    },
    editVisualBody(value,group='typing-body') {
      if (!state.resultEdit || state.busy || state.photoBusy) return;
      const positions=value.pictures?new Map(value.pictures.map(picture=>[picture.id,picture.after])):null,extras=(state.resultEdit.extraIllustrations||[]).filter(picture=>!positions||positions.has(picture.id)).map(picture=>positions?{...picture,after:positions.get(picture.id)}:picture);
      if(state.resultEdit.body===value.body&&state.resultEdit.illustrationAfter===value.illustrationAfter&&!!state.resultEdit.illustration===value.hasIllustration&&JSON.stringify(extras.map(x=>[x.id,x.after]))===JSON.stringify((state.resultEdit.extraIllustrations||[]).map(x=>[x.id,x.after])))return;
      commitEdit({ ...state.resultEdit, body: value.body,caret:value.caret,extraIllustrations:extras, illustrationAfter: value.illustrationAfter, ...(value.hasIllustration ? {} : { illustration: null, includeIllustration: false }) },group);
    },
    cancelResultEdit() { if (state.resultEdit) { activeGeneration?.abort(); activeGeneration = null; } activePhoto?.abort(); activePhoto = null;clearEditHistory();update({ resultEdit: null,editUndoCount:0,editRedoCount:0, busy: false, activity: null, photoBusy: null, error: null, feedback: null }); },
    async saveResultEdit() {
      if (!state.resultEdit || state.busy || state.photoBusy) return;
      const edit = state.resultEdit;
      let next; try { next = createDraft(edit, ++nextRevision); } catch (error) { update({ error: error instanceof RangeError ? '正文超过 80000 字，请缩短。' : '成稿正文不能为空。' }); return; }
      const previous = state.draft;
      next = { ...previous, ...moveIllustration(next,edit.illustrationAfter), schemaVersion: 2, cover: edit.cover, illustration: edit.illustration,extraIllustrations:edit.extraIllustrations||[], headerAnimation: edit.headerAnimation };
      if (previous.title !== next.title && next.cover?.source === 'template') {
        const controller = new AbortController(); activeGeneration = controller;
        update({ busy: true, activity: 'local' });
        try { next.cover = await renderArtwork({ kind: 'cover', title: next.title, preferences: state.preferences, signal: controller.signal }); }
        catch { next.cover = null; }
        if (closed || activeGeneration !== controller || state.resultEdit?.sessionId !== edit.sessionId) return;
        activeGeneration = null;
      }
      if(previous.body!==next.body)delete next.writingReview;
      clearEditHistory();update({ draft: next, input:{...state.input,title:next.title,summary:next.summary,author:next.author},autoMetadata:{title:previous.title===next.title&&state.autoMetadata.title,summary:previous.summary===next.summary&&state.autoMetadata.summary},resultEdit: null,variant:edit.variant,editUndoCount:0,editRedoCount:0, busy: false, activity: null, includeIllustration: edit.includeIllustration, artworkErrors: edit.artworkErrors, notices: [...edit.notices.filter(key => key !== 'coverFailed' || !next.cover), ...(!next.cover && !edit.notices.includes('coverFailed') ? ['coverFailed'] : [])], feedback: { key: 'resultSaved' }, error: null });
    },
    replacePhoto,
    uploadPhotos,
    changeExtraPhoto(id,after,remove=false){
      if(state.busy||state.photoBusy||(!state.resultEdit&&!current()))return;const target=state.resultEdit||state.draft,extras=(target.extraIllustrations||[]).filter(picture=>!remove||picture.id!==id).map(picture=>picture.id===id?{...picture,after:after||null}:picture);
      if(state.resultEdit)commitEdit({...target,extraIllustrations:extras,artworkRevision:target.artworkRevision+1});else update({draft:bump(target,{extraIllustrations:extras})});
    },
    removeIllustration() {
      if (!state.resultEdit && !current()) return;
      if (activePhoto && state.photoBusy === 'illustration') { activePhoto.abort(); activePhoto = null; }
      if (state.photoBusy && state.photoBusy!=='illustration') return;
      const target = state.resultEdit || state;
      const artworkErrors = { ...target.artworkErrors }; delete artworkErrors.illustration;
      const notices = target.notices.filter(key=>!['illustrationFailed','illustrationFallback'].includes(key));
      if(state.resultEdit)commitEdit({...state.resultEdit,illustration:null,includeIllustration:false,artworkRevision:state.resultEdit.artworkRevision+1,notices,artworkErrors});
      update({ ...(!state.resultEdit ? { draft: bump(state.draft,{ illustration: null }), includeIllustration: false, notices, artworkErrors }:{}), photoBusy: null, feedback: { key: 'illustrationRemoved' } });
    },
    placeIllustration(id) {
      if (state.photoBusy) return;
      if (state.resultEdit) {
        try { const blocks = parseBody(state.resultEdit.body);commitEdit({ ...state.resultEdit, illustrationAfter: blocks.some(block=>block.id===id) ? id : null, artworkRevision: state.resultEdit.artworkRevision + 1 }); } catch {}
      } else if (current()) update({ draft: bump(moveIllustration(state.draft,id),{}), feedback: null });
    },
    tell(feedback) { update({ feedback }); },
    dispose() { closed = true; activeRestore?.abort();activeLibrary?.abort();cancel(); listeners.clear(); },
  };
}
