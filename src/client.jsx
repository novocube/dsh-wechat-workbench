import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { renderArtwork, readArtworkFile, MAX_IMAGE_BYTES } from './artwork.js';
import { clipboardPayload, renderBody, renderEditableBody, parseBody,articlePictures, FIELD_LIMITS, characterCount, MAX_BODY_LENGTH } from './draft.js';
import { readVisualBody,editorSelection,restoreEditorSelection } from './editor.js';
import { DEFAULT_HEADER_LINES,renderHeaderAnimation,CAROUSEL_STYLES } from './animation.js';
import {completeArticle,completeDocument} from './export.js';
import {articleHtmlFilename} from './export-filename.js';
import { copyRich, copyText } from './clipboard.js';
import { createWorkbench } from './workbench.js';
import { dictionaries, examples } from './strings.js';
import css from './workbench.css';
import { createAI } from './ai.js';
import { ARK_BASE, NOVOCUBE_API_BASE, COMFY_GATEWAY_BASE, DEFAULT_CONFIG, STYLES, AUDIENCES, loadSettings, saveSettings } from './settings.js';
import { IMAGE_TEMPLATES, IMAGE_ASPECTS } from './comfy-templates.js';
import { version } from '../package.json';

const NS = 'novocube.wechat-workbench';
const PANEL = 'novocube.wechat-workbench';
export const inject = ['slots', 'locale'];

function Icon({ size = 16 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3.5h7l4 4v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z M14 4v4h4m-9 4h5m-5 4h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><path d="M18 12.5a3.5 3.5 0 0 1-3.5 3.5 3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 1 3.5-3.5 3.5 3.5 0 0 1-3.5-3.5Z" fill="currentColor"/></svg>;
}

function useArtworkURL(asset) {
  const [entry, setEntry] = useState(null);
  useEffect(() => {
    if (!asset) return;
    const url = URL.createObjectURL(asset.blob);
    setEntry({ asset, url });
    return () => URL.revokeObjectURL(url);
  }, [asset]);
  return entry?.asset === asset ? entry?.url : undefined;
}
const assetKeys=new WeakMap();let nextAssetKey=0;
function usePictureURLs(draft){
  const pictures=articlePictures(draft),signature=pictures.map(picture=>{if(!assetKeys.has(picture.asset))assetKeys.set(picture.asset,++nextAssetKey);return`${picture.id}:${assetKeys.get(picture.asset)}`;}).join('|'),registry=useRef(new Map()),[,refresh]=useState(0);
  useEffect(()=>{const used=new Set(pictures.map(picture=>picture.asset));for(const asset of used)if(!registry.current.has(asset))registry.current.set(asset,URL.createObjectURL(asset.blob));for(const[asset,url]of registry.current)if(!used.has(asset)){URL.revokeObjectURL(url);registry.current.delete(asset);}refresh(value=>value+1);},[signature]);
  useEffect(()=>()=>{for(const url of registry.current.values())URL.revokeObjectURL(url);registry.current.clear();},[]);
  return Object.fromEntries(pictures.filter(picture=>registry.current.has(picture.asset)).map(picture=>[picture.id,registry.current.get(picture.asset)]));
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    // The browser may read the URL asynchronously after starting download.
    setTimeout(() => URL.revokeObjectURL(url), 15_000);
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function Field({ id, value, t, actions, multiline = false, disabled = false, result = false }) {
  const count = characterCount(value);
  const limit = FIELD_LIMITS[id];
  const hintId = `ww-${result ? 'result-' : ''}${id}-count`;
  const fieldProps = {
    id: `ww-${result ? 'result-' : ''}${id}`, value, disabled,
    'aria-describedby': limit === undefined ? 'ww-body-help' : `${hintId} ${hintId}-help`,
    onChange: (event) => (result ? actions.editResult : actions.edit)(id, event.target.value),
    placeholder: t(`${id}Placeholder`),
  };
  return <div className={`ww-field ww-field-${id}`}>
    <label htmlFor={fieldProps.id}>{t(id)}{!result && <span>{t('optional')}</span>}</label>
    {multiline ? <textarea {...fieldProps} rows={id === 'body' ? 12 : 2}/> : <input type="text" {...fieldProps}/>}
    {limit !== undefined && <span id={hintId} className={count > limit ? 'ww-warn' : 'ww-muted'}>{t('fieldCount', { count, limit })}{count > limit ? ` · ${t('overLimit')}` : ''}</span>}
    {limit !== undefined && !result && <p id={`${hintId}-help`} className="ww-help">{t(`${id}OptionalHint`)}</p>}
  </div>;
}

function Upload({ disabled, kind, actions, t }) {
  const change = (event) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void actions.replacePhoto(kind, file);
  };
  return <label className="ww-upload">
    <span>{t('replace')}</span>
    <input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} aria-label={t('upload', { asset: t(kind) })} onChange={change}/>
  </label>;
}

function ArtworkControls({ draft, state, editable, actions, t }) {
  const disabled = !editable || Boolean(state.photoBusy);
  return <section className="ww-artwork" aria-label={t('gallery')}>
    <p className="ww-help">{t('imageHelp', { mb: MAX_IMAGE_BYTES / 1024 / 1024 })}</p>
    {['cover', 'illustration'].map((kind) => <div className="ww-artrow" key={kind}>
      <span>{t(kind)}</span>
      <div className="ww-buttons">
        <Upload {...{ disabled, kind, actions, t }}/>
        <button type="button" disabled={disabled} onClick={() => void actions.replacePhoto(kind)}>{t(kind === 'cover' ? 'generateCover' : draft.illustration ? 'nextIllustration' : 'addIllustration')}</button>
        <button type="button" disabled={disabled||!!state.configLoadIssue} onClick={() => void actions.replacePhoto(kind, null, true)}>{t('aiImage')}</button>
        {kind === 'illustration' && draft.illustration && <button type="button" disabled={!editable || !!state.photoBusy&&state.photoBusy!=='illustration'} onClick={actions.removeIllustration}>{t('removeIllustration')}</button>}
      </div>
    </div>)}
    {draft.illustration && <div className="ww-field ww-placement">
      <label htmlFor="ww-placement">{t('position')}</label>
      <select id="ww-placement" disabled={disabled} value={draft.illustrationAfter ?? ''} onChange={(event) => actions.placeIllustration(event.target.value)}>
        <option value="">{t('atEnd')}</option>
        {draft.blocks.map((block, index) => {
          const chars = Array.from(block.lines[0].replaceAll('**', ''));
          return <option key={block.id} value={block.id}>{t('afterBlock', { index: index + 1, text: chars.slice(0, 18).join('') + (chars.length > 18 ? '…' : '') })}</option>;
        })}
      </select>
    </div>}
    <div className="ww-extra-photos"><label className="ww-upload"><span>{t('uploadMorePhotos')}</span><input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={disabled||articlePictures(draft).length>=12} aria-label={t('uploadManyPhotos')} onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void actions.uploadPhotos(files);}}/></label><span className="ww-help">{t('photoCount',{count:articlePictures(draft).length})}</span>
      {(draft.extraIllustrations||[]).map((picture,index)=><div className="ww-extra-photo" key={picture.id}><strong>{t('extraPhoto',{index:index+2})}</strong><div className="ww-buttons"><label className="ww-upload"><span>{t('replace')}</span><input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled} aria-label={t('replaceExtraPhoto',{index:index+2})} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void actions.uploadPhotos([file],picture.id);}}/></label><button type="button" disabled={disabled} onClick={()=>actions.changeExtraPhoto(picture.id,null,true)}>{t('removeIllustration')}</button></div><label>{t('position')}<select aria-label={t('extraPhotoPosition',{index:index+2})} value={picture.after||''} disabled={disabled} onChange={event=>actions.changeExtraPhoto(picture.id,event.target.value)}><option value="">{t('atEnd')}</option>{draft.blocks.map((block,i)=><option key={block.id} value={block.id}>{t('afterBlock',{index:i+1,text:Array.from(block.lines[0].replaceAll('**','')).slice(0,18).join('')})}</option>)}</select></label></div>)}
    </div>
    {state.notices.some((key) => ['coverFailed', 'illustrationFailed', 'placementReset', 'coverFallback', 'illustrationFallback'].includes(key)) && <ul className="ww-notices" role="status">
      {state.notices.filter((key) => ['coverFailed', 'illustrationFailed', 'placementReset', 'coverFallback', 'illustrationFallback'].includes(key)).map((key) => <li key={key}>{t(key)}</li>)}
    </ul>}
    {Object.entries(state.artworkErrors || {}).map(([kind,message]) => <p className="ww-warn ww-image-error" role="status" key={kind}>{t(kind)}：{message}</p>)}
    {state.photoBusy && <p className="ww-help" role="status">{t('imageWorking')}</p>}
  </section>;
}

function Handoff({ draft, state, enabled, actions, t, handoffRef }) {
  const [failedRich, setFailedRich] = useState(null);
  const [deliveryBusy,setDeliveryBusy]=useState(false),[manualPayload,setManualPayload]=useState(null);
  useEffect(()=>{setManualPayload(null);setFailedRich(null);},[draft.revision]);
  const bodyRef = useRef(null);
  const manual = failedRich === draft.revision;
  const stillCurrent = () => {
    const latest = actions.getSnapshot();
    return latest.draft?.revision === draft.revision && latest.appliedVersion === latest.inputVersion && !latest.busy && !latest.photoBusy && !latest.resultEdit && !latest.sourceBusy && !latest.draftLoading;
  };
  const doCopy = async (field) => {
    if (!stillCurrent()||deliveryBusy) return;
    let prepared;setDeliveryBusy(true);
    try {
      if(field==='complete')await copyRich(completeArticle(draft).then(payload=>{if(!stillCurrent())throw new Error('stale');prepared=payload;return payload;}));
      else if (field === 'body') await copyRich(clipboardPayload(draft, t('marker')));
      else await copyText(draft[field]);
      if (!stillCurrent()) return;
      if (field === 'body'||field==='complete') setFailedRich(null);
      actions.tell({ key: field==='complete'?'copiedComplete':field === 'body' ? 'copiedRich' : 'copiedText' });
    } catch {
      if (!stillCurrent()) return;
      if (field === 'body'||field==='complete') {setFailedRich(draft.revision);setManualPayload(prepared||null);}
      actions.tell({ key: field === 'body'||field==='complete' ? 'fallbackTitle' : 'copyFailed', error: true });
    }finally{setDeliveryBusy(false);}
  };
  const doDownload = async (kind) => {
    if (!stillCurrent()||deliveryBusy) return;setDeliveryBusy(true);
    try {
      if (kind === 'html') {const html=await completeDocument(draft,t('language'));if(!stillCurrent())return;download(new Blob([html],{type:'text/html;charset=utf-8'}),articleHtmlFilename(draft.title,t('htmlFilename')));}
      else {const asset=kind==='animation'?draft.headerAnimation:draft[kind];download(asset.blob,asset.name);}
      actions.tell({ key: 'downloadStarted' });
    } catch { if(stillCurrent())actions.tell({ key: 'downloadFailed', error: true }); }finally{setDeliveryBusy(false);}
  };
  const selectBody = () => {
    if (!stillCurrent()) return;
    try {
      const selection = window.getSelection();
      if (!selection || !bodyRef.current) throw new Error();
      const range = document.createRange();
      range.selectNodeContents(bodyRef.current);
      selection.removeAllRanges();
      selection.addRange(range);
      actions.tell({ key: 'selectedBody' });
    } catch { actions.tell({ key: 'selectionFailed', error: true }); }
  };
  return <section className="ww-handoff" ref={handoffRef} tabIndex={-1} aria-label={t('handoff')}>
    <h3>{t('handoff')}</h3>
    <p className="ww-help">{t('handoffHint')}</p>
    {articlePictures(draft).length>0 && <p className="ww-marker-note">{t('withIllustration')}</p>}
    {draft.headerAnimation && <p className="ww-marker-note">{t('animationHandoff')}</p>}
    {enabled && <dl className="ww-metadata" aria-label={t('outputMeta')}>
      {['title', 'summary', 'author'].filter((field) => draft[field]).map((field) => (
        <div key={field}><dt>{t(field)}</dt><dd>{draft[field]}</dd><button type="button" onClick={() => void doCopy(field)}>{t(`copy${field[0].toUpperCase()}${field.slice(1)}`)}</button></div>
      ))}
    </dl>}
    <div className="ww-buttons">
      <button className="ww-primary" type="button" disabled={!enabled||deliveryBusy} onClick={()=>void doCopy('complete')}>{t('copyComplete')}</button>
      <button type="button" disabled={!enabled||deliveryBusy} onClick={() => void doCopy('body')}>{t('copyBody')}</button>
      <button type="button" disabled={!enabled||deliveryBusy} onClick={() => void doDownload('html')}>{t('downloadHTML')}</button>
      {draft.cover && <button type="button" disabled={!enabled} onClick={() => doDownload('cover')}>{t('downloadCover')}</button>}
      {draft.illustration && <button type="button" disabled={!enabled} onClick={() => doDownload('illustration')}>{t('downloadIllustration')}</button>}
      {draft.headerAnimation && <button type="button" disabled={!enabled} onClick={() => doDownload('animation')}>{t('downloadAnimation')}</button>}
    </div>
    {deliveryBusy&&<p className="ww-help" role="status">{t('preparingComplete')}</p>}
    {state.feedback && <p className={state.feedback.error ? 'ww-warn' : 'ww-feedback'} role="status">{t(state.feedback.key)}</p>}
    {manual && enabled && <div className="ww-manual">
      <p className="ww-help">{t('fallbackHint')}</p>
      <button type="button" onClick={selectBody}>{t('selectBody')}</button>
      <div ref={bodyRef} className="ww-paper ww-manual-body" dangerouslySetInnerHTML={{ __html: manualPayload?.html||renderBody(draft, { marker: t('marker') }) }}/>
    </div>}
  </section>;
}

function Preview({ state, actions, t }) {
  const { draft, inputVersion, appliedVersion, busy } = state;
  const coverURL = useArtworkURL(draft?.cover);
  const imageURLs = usePictureURLs(draft);
  const handoffRef = useRef(null);
  const goToHandoff = () => handoffRef.current?.focus();
  const stale = Boolean(draft && inputVersion !== appliedVersion);
  const editable = Boolean(draft && !stale && !busy && !state.resultEdit && !state.sourceBusy && !state.draftLoading);
  const enabled = editable && !state.photoBusy;
  return <section className="ww-panel ww-preview" aria-labelledby="ww-preview-title">
    <div className="ww-panel-head">
      <div><h2 id="ww-preview-title">{t('preview')}</h2><p className="ww-help">{t('previewHint')}</p></div>
      <span className="ww-badge" role="status">{t(busy ? 'generating' : stale ? 'statusEditing' : draft ? 'statusReady' : 'statusEmpty')}</span>
    </div>
    {stale && <p className="ww-warn ww-stale">{t('staleHint')}</p>}
    {!draft ? <div className="ww-empty"><div className="ww-empty-art" aria-hidden="true"><span/><i/><i/><i/><b>✦</b></div><strong>{t('empty')}</strong><span>{t('emptyHint')}</span></div> : <>
      {enabled && <button className="ww-jump" type="button" onClick={goToHandoff}>{t('goToHandoff')}</button>}
      <div className="ww-preview-tools"><span className="ww-muted">{t(draft.verbatim ? 'verbatimDraft' : draft.generatedBy === 'ai' ? 'aiDraft' : 'localDraft')} · v{draft.revision}</span><button type="button" disabled={!editable || !!state.photoBusy} onClick={actions.beginResultEdit}>{t('editResult')}</button></div>
      {draft.writingReview && <details className={`ww-writing-review ${draft.writingReview.status==='failed'?'ww-warn':''}`}><summary>{t(draft.writingReview.status==='applied'?'writingReviewed':'writingReviewFailed')}</summary><p>{draft.writingReview.detail}</p><a href="https://github.com/op7418/Humanizer-zh" target="_blank" rel="noreferrer">Humanizer-zh · MIT</a><h4>{t('beforeWritingReview')}</h4><pre>{draft.writingReview.beforeBody}</pre></details>}
      {state.resultEdit ? <ResultEditor {...{ state, actions, t }}/> : <article className="ww-paper ww-phone" aria-busy={busy} aria-label={t('preview')} tabIndex={0}>
        {coverURL ? <img className="ww-cover" src={coverURL} alt={t('coverAlt')}/> : <p className="ww-cover-note">{t('noCover')}</p>}
        <header><h3>{draft.title}</h3>{draft.author && <p>{draft.author}</p>}</header>
        <HeaderAnimation asset={draft.headerAnimation} t={t}/>
        <div dangerouslySetInnerHTML={{ __html: renderBody(draft, { imageURLs, imageAlt: t('illustrationAlt'), marker: t('marker'), includeHeaderMarker:false }) }}/>
      </article>}
      {!state.resultEdit && <AnimationControls {...{state,actions,t}} draft={draft} disabled={!enabled}/>}
      <Chat {...{ state, actions, t }} enabled={enabled&&!state.configLoadIssue}/>
      {draft.cover?.truncated && <p className="ww-warn">{t('coverTruncated')}</p>}
      {!state.resultEdit && <ArtworkControls {...{ draft, state, editable, actions, t }}/>}
      <Handoff {...{ draft, state, enabled, actions, t, handoffRef }}/>
    </>}
  </section>;
}

function Sources({ state, actions, t }) {
  const [links, setLinks] = useState('');
  return <section className="ww-sources" aria-label={t('sourceLinks')}><label htmlFor="ww-source-links">{t('sourceLinks')}<small>{t('sourceLinkHint')}</small></label><div className="ww-source-input"><textarea id="ww-source-links" value={links} disabled={!!state.resultEdit || state.sourceBusy} rows={2} onChange={event => setLinks(event.target.value)} placeholder="https://…"/><button type="button" disabled={!links.trim() || state.sourceBusy || !!state.resultEdit} onClick={() => void actions.readSources(links)}>{t('readSources')} ↗</button></div><p className="ww-help">{t('sourcePrivacy')}</p>
    {state.sources.map(source => <div key={source.url} className="ww-source-card"><div><a href={source.url} target="_blank" rel="noreferrer">{source.title || source.url}</a><button type="button" disabled={!!state.resultEdit} onClick={() => actions.removeSource(source.url)} aria-label={t('removeSource')}>×</button></div>{source.error ? <p className="ww-warn">{source.error}</p> : <><p>{source.text.slice(0,160)}…</p><small>{source.text.length} {t('characters')}{source.truncated ? ` · ${t('sourceTruncated')}` : ''}</small><details><summary>{t('viewSource')}</summary><pre>{source.text}</pre></details></>}</div>)}
  </section>;
}

function ImageMaterials({state,actions,t}) {
  const disabled=!!state.resultEdit||state.busy||!!state.photoBusy||state.sourceBusy||state.draftLoading;
  return <section className="ww-image-materials" aria-label={t('imageMaterials')}>
    <div className="ww-material-heading"><strong>{t('imageMaterials')}</strong><small>{t('optional')} · {state.imageMaterials.length}/8</small></div>
    <p className="ww-help">{t('materialImageHint')}</p>
    <label className="ww-upload ww-material-upload"><span>＋ {t('uploadMaterialImages')}</span><input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={disabled||state.imageMaterials.length>=8} aria-label={t('uploadMaterialImages')} onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void actions.uploadMaterials(files);}}/></label>
    <div className="ww-material-grid">{state.imageMaterials.map((item,index)=><div className="ww-material-card" key={item.id}><CarouselThumbnail asset={item.asset}/><div className="ww-material-heading"><strong>{t('materialImageNumber',{index:index+1})}</strong><button type="button" disabled={disabled} aria-label={t('removeMaterialImage',{index:index+1})} onClick={()=>actions.removeMaterial(item.id)}>×</button></div><label>{t('materialCaption')}<textarea rows={2} maxLength={500} value={item.caption} disabled={disabled} aria-label={t('materialCaptionNumber',{index:index+1})} placeholder={t('materialCaptionPlaceholder')} onChange={event=>actions.editMaterial(item.id,{caption:event.target.value})}/></label><label className="ww-material-check"><input type="checkbox" checked={item.useInArticle} disabled={disabled} onChange={event=>actions.editMaterial(item.id,{useInArticle:event.target.checked})}/>{t('useMaterialInArticle')}</label></div>)}</div>
    <label className="ww-material-check"><input type="checkbox" checked={state.preferences.visualReference} disabled={disabled} onChange={event=>actions.setPreferences({visualReference:event.target.checked})}/>{t('visualReference')}</label><p className="ww-help">{t(state.preferences.visualReference?'visualReferenceOnHint':'visualReferenceOffHint')}</p>
  </section>;
}

function TitleSuggestions({state,actions,t}) {
  const [custom,setCustom]=useState(state.draft?.title||'');
  useEffect(()=>setCustom(state.draft?.title||''),[state.draft?.title]);
  if(!state.draft)return null;
  const enabled=state.inputVersion===state.appliedVersion&&!state.busy&&!state.photoBusy&&!state.sourceBusy&&!state.resultEdit&&!state.draftLoading;
  return <section className="ww-title-suggestions" aria-label={t('titleSuggestions')}><strong>{t('titleSuggestions')}</strong><p className="ww-help">{t('titleSuggestionHint')}</p><div className="ww-title-options">{(state.draft.titleCandidates||[]).map((title,index)=><button type="button" key={title} disabled={!enabled} aria-pressed={state.draft.title===title} onClick={()=>void actions.applyTitle(title)}><span>{String(index+1).padStart(2,'0')}</span>{title}</button>)}</div><label htmlFor="ww-custom-title">{t('customTitle')}</label><div className="ww-custom-title"><input id="ww-custom-title" type="text" value={custom} disabled={!enabled} maxLength={2000} onChange={event=>setCustom(event.target.value)}/><button type="button" disabled={!enabled||!custom.trim()} onClick={()=>void actions.applyTitle(custom)}>{t('applyTitle')}</button></div>{!enabled&&<p className="ww-help">{t('titleNeedsCurrent')}</p>}</section>;
}

function Preferences({ state, actions, t }) {
  const prefs = state.preferences;
  const toggle = (field, id) => actions.setPreferences({ [field]: prefs[field].includes(id) ? prefs[field].filter(x => x !== id) : [...prefs[field], id] });
  return <section className="ww-preferences">
    <div className="ww-section-label"><span>02</span><h3>{t('creativeDirection')}</h3><small>{t('multipleChoice')}</small></div>
    <fieldset disabled={!!state.resultEdit}><legend>{t('writingStyle')}</legend><div className="ww-style-options">{STYLES.map((style, index) => <label key={style.id} style={{ '--choice-color': style.color, '--choice-tint': style.tint }} className={`ww-style-choice ${prefs.styles.includes(style.id) ? 'is-selected' : ''}`}>
      <input type="checkbox" checked={prefs.styles.includes(style.id)} onChange={() => toggle('styles', style.id)}/><span className="ww-choice-icon" aria-hidden="true">{['⌘','▥','◡','▤'][index]}</span><strong>{t('language') === 'en' ? style.en : style.label}</strong><small>{t('language') === 'en' ? style.en : style.hint}</small>
    </label>)}</div></fieldset>
    <fieldset disabled={!!state.resultEdit}><legend>{t('readingAudience')}</legend><div className="ww-audience-options">{AUDIENCES.map(option => <label key={option.id}><input type="checkbox" checked={prefs.audiences.includes(option.id)} onChange={() => toggle('audiences', option.id)}/><span>{t('language') === 'en' ? option.en : option.label}</span></label>)}</div></fieldset>
    <p className="ww-editorial-hint">{t('editorialHint')}</p>
    <label className="ww-ai-image-option"><input type="checkbox" checked={prefs.lessAITone} disabled={!!state.resultEdit} onChange={event=>actions.setPreferences({lessAITone:event.target.checked})}/><span>{t('lessAITone')}</span><small>Humanizer-zh · MIT</small></label><p className="ww-help">{t('lessAIToneHint')}</p>
    <label className="ww-ai-image-option"><input type="checkbox" checked={prefs.imageMode === 'ai'} disabled={!!state.resultEdit} onChange={event => actions.setPreferences({ imageMode: event.target.checked ? 'ai' : 'template' })}/><span>{t('useAIImages')}</span><small>{t('twoImages')}</small></label>
    <p className="ww-help">{t('aiPrivacy')}</p>
  </section>;
}

function VisualBody({ draft, edit, disabled, actions, t }) {
  const bodyRef = useRef(null);
  const changing=useRef(false);
  const imageURLs=usePictureURLs(draft),imageKey=Object.values(imageURLs).join('|');
  const [editorError,setEditorError] = useState(null);
  useEffect(() => {
    if (bodyRef.current) {bodyRef.current.innerHTML = renderEditableBody(draft,{ imageURLs, imageAlt: t('illustration') });restoreEditorSelection(bodyRef.current,edit.caret);}
  },[edit.sessionId,edit.artworkRevision,imageKey]);
  const capture=()=>actions.captureEditCaret(editorSelection(bodyRef.current));
  const apply = (group='typing-body') => {
    if(changing.current)return;
    try { actions.editVisualBody({...readVisualBody(bodyRef.current),caret:editorSelection(bodyRef.current)},group); setEditorError(null); }
    catch(error) { setEditorError(error.message); }
  };
  const format = (command,value) => {
    const selection = window.getSelection();
    if (!selection?.anchorNode || !bodyRef.current?.contains(selection.anchorNode)) { bodyRef.current?.focus(); return; }
    const element=selection.anchorNode.nodeType===3?selection.anchorNode.parentElement:selection.anchorNode;
    if(command!=='bold'&&element.closest?.('td,th')){setEditorError('表格单元格可直接改字或加粗；段落格式请在表格外使用。');return;}
    capture();changing.current=true;try{document.execCommand(command,false,value);}finally{changing.current=false;}
    apply(null);
  };
  const paste = event => {
    event.preventDefault();
    if (disabled) return;
    const text = event.clipboardData?.getData('text/plain') || '';
    if (text) { capture();changing.current=true;try{document.execCommand('insertText',false,text);}finally{changing.current=false;}apply(null); }
  };
  return <div className="ww-visual-editor"><div className="ww-rich-toolbar" role="toolbar" aria-label={t('textFormatting')}>
    {[['bold',null,'boldText'],['formatBlock','h2','headingText'],['insertUnorderedList',null,'listText'],['formatBlock','blockquote','quoteText'],['formatBlock','p','paragraphText']].map(([command,value,key]) => <button type="button" key={key} disabled={disabled} onMouseDown={event=>event.preventDefault()} onClick={()=>format(command,value)}>{t(key)}</button>)}
  </div><div ref={bodyRef} className="ww-rich-body ww-paper" contentEditable={!disabled} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={t('visualArticleBody')} onBeforeInput={capture} onInput={()=>apply()} onPaste={paste} onDrop={event=>event.preventDefault()}/>{editorError && <p role="alert" className="ww-warn">{editorError}</p>}</div>;
}

function ResultEditor({ state, actions, t }) {
  const [mode,setMode] = useState('visual');
  const edit = state.resultEdit;
  const coverURL = useArtworkURL(edit.cover);
  let blocks = []; try { blocks = parseBody(edit.body); } catch {}
  const draft = { ...state.draft, ...edit, blocks };
  const locked = state.busy || !!state.photoBusy;
  const editorState = { ...state, notices: edit.notices, artworkErrors: edit.artworkErrors };
  const shortcut=event=>{if(event.isComposing||!(event.metaKey||event.ctrlKey)||event.altKey)return;const key=event.key.toLowerCase();if(key==='z'||key==='y'&&event.ctrlKey){event.preventDefault();if(event.shiftKey||key==='y')actions.redoEdit();else actions.undoEdit();}};
  return <div className="ww-result-editor" onKeyDown={shortcut}><p className="ww-marker-note">{t('resultEditHint')}</p>
    <div className="ww-edit-history" role="toolbar" aria-label={t('editHistory')}><button type="button" disabled={!state.editUndoCount&&!state.photoBusy&&state.activity!=='animation'} onMouseDown={event=>event.preventDefault()} onClick={actions.undoEdit}>{t('undoEdit')} <small>⌘ / Ctrl Z</small></button><button type="button" disabled={!state.editRedoCount||locked} onMouseDown={event=>event.preventDefault()} onClick={actions.redoEdit}>{t('redoEdit')} <small>⇧ ⌘ / Ctrl Z</small></button></div>
    {coverURL && <img src={coverURL} alt={t('coverAlt')} className="ww-edit-cover"/>}
    <div className="ww-form">{['title','author','summary'].map(id => <Field key={id} id={id} value={edit[id]} result multiline={id === 'summary'} disabled={locked} {...{ actions, t }}/>)}</div>
    <HeaderAnimation asset={edit.headerAnimation} t={t}/>
    <AnimationControls {...{state,actions,t}} draft={draft} disabled={locked}/>
    <div className="ww-editor-mode"><strong>{t('articleBody')}</strong><div className="ww-buttons">{['visual','markdown'].map(value => <button type="button" key={value} disabled={locked} aria-pressed={mode === value} onClick={()=>setMode(value)}>{t(value === 'visual' ? 'visualMode' : 'markdownMode')}</button>)}</div></div>
    {mode === 'visual' ? <VisualBody {...{draft,edit,actions,t}} disabled={locked}/> : <Field id="body" value={edit.body} result multiline disabled={locked} {...{actions,t}}/>}
    <ArtworkControls draft={draft} state={editorState} editable={!state.busy} {...{actions,t}}/>
    <div className="ww-buttons"><button className="ww-primary" disabled={locked} type="button" onClick={() => void actions.saveResultEdit()}>{t('saveResult')}</button><button disabled={state.busy} type="button" onClick={actions.cancelResultEdit}>{t('cancelEdit')}</button></div>
  </div>;
}

function HeaderAnimation({asset,t}) {
  const url=useArtworkURL(asset);
  return url?<img className="ww-header-animation" src={url} alt={t('animationAlt')}/>:null;
}

function AnimationControls({state,actions,t,draft,disabled}) {
  const [lines,setLines]=useState(draft.headerAnimation?.lines||DEFAULT_HEADER_LINES);
  const [mode,setMode]=useState(draft.headerAnimation?.mode||'text'),[style,setStyle]=useState(draft.headerAnimation?.style||'minimal'),[holdMs,setHoldMs]=useState(draft.headerAnimation?.holdMs||2000),[images,setImages]=useState(draft.headerAnimation?.images||[]),[captions,setCaptions]=useState(draft.headerAnimation?.captions||[]),[uploading,setUploading]=useState(false),[uploadError,setUploadError]=useState(null),uploadController=useRef(null);
  const [open,setOpen]=useState(true);
  useEffect(()=>()=>uploadController.current?.abort(),[]);
  useEffect(()=>{if(state.animationRequested){setOpen(true);if(state.carouselRequestedMode)setMode(state.carouselRequestedMode);}},[state.animationRequested,state.carouselRequestedMode]);
  useEffect(()=>{const asset=draft.headerAnimation;if(asset){setMode(asset.mode||'text');if(asset.lines?.length)setLines(asset.lines);setImages(asset.images||[]);setCaptions(asset.captions||[]);setStyle(asset.style||'minimal');setHoldMs(asset.holdMs||2000);}},[draft.headerAnimation]);
  const locked=disabled||uploading;
  const upload=async event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';if(!files.length)return;if(images.length+files.length>8){setUploadError(t('carouselMaxImages'));return;}const controller=new AbortController();uploadController.current=controller;setUploading(true);setUploadError(null);try{const values=[];for(const file of files)values.push(await readArtworkFile(file,{signal:controller.signal}));if(!controller.signal.aborted){setImages([...images,...values]);setCaptions([...captions,...values.map(()=>'')]);}}catch(error){if(!controller.signal.aborted)setUploadError(error.message);}finally{if(uploadController.current===controller){uploadController.current=null;setUploading(false);}}};
  const shift=(index,delta)=>{const next=[...images],notes=[...captions],target=index+delta;[next[index],next[target]]=[next[target],next[index]];[notes[index],notes[target]]=[notes[target],notes[index]];setImages(next);setCaptions(notes);};
  return <details className="ww-animation-controls" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>{t('headerAnimation')}<span>{t('animationStyle')}</span></summary>
    <p className="ww-help">{t('animationHint')}</p>
    <div className="ww-carousel-options"><div className="ww-carousel-mode" role="group" aria-label={t('carouselMode')}><span>{t('carouselMode')}</span><div>{['text','images'].map(value=><button key={value} type="button" aria-pressed={mode===value} disabled={locked} onClick={()=>{setMode(value);if(value==='images'&&style==='minimal')setStyle('editorial');}}>{t(value==='text'?'carouselText':'carouselImages')}</button>)}</div></div><label>{t('carouselStyle')}<select id="ww-carousel-style" value={style} disabled={locked} onChange={event=>setStyle(event.target.value)}>{CAROUSEL_STYLES.map(item=><option key={item.id} value={item.id}>{t(`carousel_${item.id}`)}</option>)}</select></label><label>{t('carouselHold')}<select id="ww-carousel-hold" value={holdMs} disabled={locked} onChange={event=>setHoldMs(Number(event.target.value))}>{[1000,2000,3000,4000,5000].map(ms=><option key={ms} value={ms}>{ms/1000} s</option>)}</select></label></div>
    {mode==='text'?<>{lines.map((line,index)=><div className="ww-carousel-line ww-field" key={index}><label htmlFor={`ww-animation-line-${index}`}>{t('carouselLine',{index:index+1})}</label><div><input id={`ww-animation-line-${index}`} type="text" value={line} disabled={locked} maxLength={128} onChange={event=>setLines(lines.map((value,at)=>at===index?event.target.value:value))}/>{lines.length>2&&<button type="button" disabled={locked} aria-label={t('removeCarouselLine',{index:index+1})} onClick={()=>setLines(lines.filter((_,at)=>at!==index))}>×</button>}</div></div>)}<button type="button" disabled={locked||lines.length>=8} onClick={()=>setLines([...lines,''])}>{t('addCarouselLine')}</button></>:<><label className="ww-upload"><span>{t('uploadCarouselImages')}</span><input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={locked||images.length>=8} aria-label={t('uploadCarouselImages')} onChange={event=>void upload(event)}/></label><button type="button" disabled={locked||!state.imageMaterials.length} onClick={()=>{const incoming=state.imageMaterials.filter(item=>!images.includes(item.asset));if(images.length+incoming.length>8){setUploadError(t('carouselMaxImages'));return;}setImages([...images,...incoming.map(item=>item.asset)]);setCaptions([...captions,...incoming.map(item=>item.caption)]);}}>{t('useUploadedMaterials')}</button><div className="ww-carousel-slides">{images.map((image,index)=><div className="ww-carousel-slide" key={index}><CarouselThumbnail asset={image}/><label>{t('carouselCaption',{index:index+1})}<input type="text" value={captions[index]||''} disabled={locked} maxLength={160} onChange={event=>setCaptions(images.map((_,at)=>at===index?event.target.value:captions[at]||''))}/></label><div className="ww-buttons"><button type="button" disabled={locked||index===0} onClick={()=>shift(index,-1)}>↑</button><button type="button" disabled={locked||index===images.length-1} onClick={()=>shift(index,1)}>↓</button><button type="button" disabled={locked} aria-label={t('removeCarouselImage',{index:index+1})} onClick={()=>{setImages(images.filter((_,at)=>at!==index));setCaptions(captions.filter((_,at)=>at!==index));}}>{t('removeIllustration')}</button></div></div>)}</div><p className="ww-help">{t('carouselImageHint')}</p></>}
    {uploadError&&<p role="alert" className="ww-warn">{uploadError}</p>}{uploading&&<p role="status" className="ww-help">{t('imageWorking')}</p>}
    <div className="ww-buttons"><button type="button" disabled={locked||(mode==='text'?lines.some(line=>!line.trim()):images.length<2)} onClick={()=>void actions.applyAnimation({mode,lines,images,captions,style,holdMs})}>{t(draft.headerAnimation?'updateAnimation':'generateAnimation')}</button>{draft.headerAnimation&&<button type="button" disabled={locked} onClick={actions.removeAnimation}>{t('removeAnimation')}</button>}</div>
    <p className="ww-help">{t('animationHandoff')}</p>
  </details>;
}
function CarouselThumbnail({asset}){const url=useArtworkURL(asset);return url?<img className="ww-carousel-thumbnail" src={url} alt=""/>:null;}

function GenerationProgress({state,actions,t}) {
  const [now,setNow]=useState(Date.now());
  const p=state.progress,active=state.busy;
  useEffect(()=>{if(!active)return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[active,p?.startedAt]);
  if(!active&&!state.photoBusy&&!state.sourceBusy)return null;
  return <section className="ww-progress-panel" aria-label={t('generationProgress')}>
    <div className="ww-progress-heading"><span className="ww-spinner"/><strong role="status">{t(state.sourceBusy?'readingSources':state.photoBusy?'imageWorking':`stage_${p?.stage||'review'}`)}</strong><button type="button" onClick={actions.cancel}>{t('cancelRequest')}</button></div>
    {active&&p&&<><div className="ww-progress-stages" aria-label={t('realStages')}>{p.steps.filter(key=>key!=='done').map(key=><span key={key} className={p.completed.includes(key)?'is-done':p.stage===key?'is-active':''}><i>{p.completed.includes(key)?'✓':p.stage===key?'●':'○'}</i>{t(`stage_${key}`)}</span>)}</div>
    <p className="ww-help ww-progress-time">{t('waitedSeconds',{seconds:Math.max(0,Math.floor((now-p.startedAt)/1000))})}{p.stage==='review'?` · ${t('modelWaiting')}`:p.detail?` · ${t('animationFrames',{completed:p.detail.completed,total:p.detail.total})}`:''}</p></>}
  </section>;
}

function Chat({ state, actions, t, enabled }) {
  const [prompt, setPrompt] = useState('');
  const submit = async event => { event.preventDefault(); const revision = state.draft.revision; await actions.refine(prompt); if (actions.getSnapshot().draft?.revision !== revision) setPrompt(''); };
  return <section className="ww-chat" aria-label={t('aiAssistant')}><div className="ww-chat-heading"><span className="ww-ai-spark" aria-hidden="true">✦</span><div><h3>{t('aiAssistant')}</h3><p className="ww-help">{t('chatHint')}</p></div><span className="ww-badge">{t('currentArticle')}</span></div>
    {state.history.length > 0 && <div className="ww-chat-history" role="log" aria-live="polite">{state.history.map((message,index) => <p key={index} className={`ww-message ww-message-${message.role}`}><small>{t(message.role === 'user' ? 'you' : 'aiAssistant')}</small>{message.role === 'assistant' && message.kind!=='animation' ? t('refineDone') : message.text}</p>)}</div>}
    <div className="ww-quick-prompts">{['shortenPrompt','openingPrompt','structurePrompt'].map(key => <button key={key} type="button" disabled={!enabled} onClick={() => setPrompt(t(key))}>{t(key)}</button>)}</div>
    <form onSubmit={submit}><label className="ww-sr-only" htmlFor="ww-chat-input">{t('revisionInstruction')}</label><textarea id="ww-chat-input" value={prompt} disabled={!enabled} maxLength={4000} rows={2} onChange={event => setPrompt(event.target.value)} placeholder={t('chatPlaceholder')}/><div className="ww-chat-footer"><small>{t('aiReview')}</small><button className="ww-primary" type="submit" disabled={!enabled || !prompt.trim()}>{t('sendRevision')} ↗</button></div></form>
  </section>;
}

function Settings({ state, actions, t, close }) {
  const [config, setConfig] = useState({ ...state.config });
  const [visible, setVisible] = useState({ token: false, imageToken: false, imageGatewayToken: false });
  const [reuseTextToken, setReuseTextToken] = useState(!state.config.imageToken && !state.config.imageTokenSaved);
  const dialogRef = useRef(null);
  useEffect(() => { const dialog = dialogRef.current; dialog.showModal(); return () => dialog.close(); }, []);
  const SAVED_FLAGS = { token: 'tokenSaved', imageToken: 'imageTokenSaved', imageGatewayToken: 'imageGatewayTokenSaved' };
  const field = (key, label, type = 'text', placeholder = '') => {
    const savedFlag = SAVED_FLAGS[key];
    const secret = Boolean(savedFlag);
    const input = <input id={`ww-config-${key}`} type={secret && visible[key] ? 'text' : type} autoComplete="off" spellCheck="false" value={config[key]} disabled={(state.configSaving || state.configTesting) || key === 'imageToken' && reuseTextToken} placeholder={secret && state.config[savedFlag] ? t('savedTokenPlaceholder') : placeholder} onChange={event => setConfig({ ...config, [key]: event.target.value })}/>;
    return <div className="ww-field"><label htmlFor={`ww-config-${key}`}>{label}</label>{secret ? <div className="ww-token-input">{input}<button type="button" disabled={(state.configSaving || state.configTesting) || key === 'imageToken' && reuseTextToken} aria-pressed={visible[key]} aria-label={t(visible[key] ? 'hideTokenLabel' : 'showTokenLabel', { kind: t(key === 'token' ? 'textToken' : key === 'imageToken' ? 'imageToken' : 'gatewayToken') })} onClick={() => setVisible({ ...visible, [key]: !visible[key] })}>{t(visible[key] ? 'hideToken' : 'showToken')}</button></div> : input}{secret && <p className="ww-help">{t(state.config[savedFlag] ? 'tokenStoredHint' : 'tokenInputHint')}</p>}</div>;
  };
  return <dialog ref={dialogRef} className="ww-dialog ww-panel" onCancel={event => { event.preventDefault(); if (!(state.configSaving || state.configTesting)) close(); }} aria-labelledby="ww-settings-title"><form onSubmit={async event => { event.preventDefault(); if (await actions.saveConfig(config, { useTextTokenForImages: reuseTextToken })) close(); }}><div className="ww-panel-head"><div><span className="ww-eyebrow">MODEL CONNECTION</span><h2 id="ww-settings-title">{t('apiSettings')}</h2></div><button type="button" disabled={(state.configSaving || state.configTesting)} onClick={close} aria-label={t('close')}>×</button></div>
    <p className="ww-help">{t('settingsHint')}</p>{state.dshDefault?.available && <p className="ww-settings-note ww-dsh-default" role="status">✦ {t('dshDefaultOn', { provider: state.dshDefault.providerName, model: state.dshDefault.model })}</p>}<button className="ww-preset" type="button" disabled={(state.configSaving || state.configTesting)} onClick={() => setConfig({ ...config, protocol: 'openai', baseURL: ARK_BASE, model: 'deepseek-v4.1-flash-economy', imageBackend: 'openai', imageBaseURL: ARK_BASE, imageModel: 'doubao-seedream-5.5', imageSize: '2K' })}>{t('arkPreset')}</button>
    <h3>{t('textModel')}</h3><div className="ww-field"><label htmlFor="ww-config-protocol">{t('protocol')}</label><select id="ww-config-protocol" disabled={(state.configSaving || state.configTesting)} value={config.protocol} onChange={event => setConfig({ ...config, protocol: event.target.value, baseURL: config.baseURL.startsWith(ARK_BASE.replace('/v3', '')) ? (event.target.value === 'anthropic' ? ARK_BASE.replace('/v3', '/v1') : ARK_BASE) : config.baseURL })}><option value="openai">OpenAI compatible · Chat Completions</option><option value="anthropic">Anthropic compatible · Messages</option></select></div>
    {field('baseURL', 'Base URL', 'url', NOVOCUBE_API_BASE)}{field('model', t('modelID'), 'text', t('modelPlaceholder'))}{field('token', 'API Token', 'password', t('tokenPlaceholder'))}
    {config.protocol === 'anthropic' && field('anthropicVersion', 'Anthropic API version')}
    <h3>{t('imageModel')}</h3>
    <div className="ww-field"><label htmlFor="ww-config-imageBackend">{t('imageBackend')}</label><select id="ww-config-imageBackend" disabled={(state.configSaving || state.configTesting)} value={config.imageBackend} onChange={event => setConfig({ ...config, imageBackend: event.target.value })}><option value="comfyui">{t('imageBackendComfy')}</option><option value="openai">{t('imageBackendOpenAI')}</option></select></div>
    {config.imageBackend === 'comfyui' ? <><p className="ww-help">{t('imageGatewayHint')}</p>
    {field('imageGateway', t('imageGateway'), 'url', COMFY_GATEWAY_BASE)}
    {field('imageGatewayToken', t('gatewayToken'), 'password', t('gatewayTokenPlaceholder'))}
    <div className="ww-field"><label htmlFor="ww-config-imageEngine">{t('imageEngine')}</label><select id="ww-config-imageEngine" disabled={(state.configSaving || state.configTesting)} value={config.imageEngine} onChange={event => setConfig({ ...config, imageEngine: event.target.value })}>{Object.keys(IMAGE_TEMPLATES).map(id => <option key={id} value={id}>{t(`engine_${id}`)}</option>)}</select></div>
    <div className="ww-field"><label htmlFor="ww-config-imageAspect">{t('imageAspect')}</label><select id="ww-config-imageAspect" disabled={(state.configSaving || state.configTesting)} value={config.imageAspect} onChange={event => setConfig({ ...config, imageAspect: event.target.value })}>{Object.keys(IMAGE_ASPECTS).map(a => <option key={a}>{a}</option>)}</select></div>
    <div className="ww-field"><label htmlFor="ww-config-imageGatewayCaPath">{t('imageCaPath')}</label><input id="ww-config-imageGatewayCaPath" type="text" autoComplete="off" spellCheck="false" disabled={(state.configSaving || state.configTesting)} value={config.imageGatewayCaPath} placeholder={t('imageCaPlaceholder')} onChange={event => setConfig({ ...config, imageGatewayCaPath: event.target.value })}/></div>
    </> : <>
    <p className="ww-help">{t('imageProtocolHint')}</p>{field('imageBaseURL', 'Image Base URL', 'url', ARK_BASE)}{field('imageModel', t('imageModelID'), 'text', t('modelPlaceholder'))}<div className="ww-buttons">{['doubao-seedream-5.5','doubao-seedream-5.0-pro','doubao-seedream-5.0-flash'].map(model => <button type="button" key={model} onClick={() => setConfig({ ...config, imageModel: model })}>{model.replace('doubao-', '')}</button>)}</div><label className="ww-ai-image-option"><input id="ww-reuse-token" type="checkbox" checked={reuseTextToken} disabled={(state.configSaving || state.configTesting)} onChange={event => setReuseTextToken(event.target.checked)}/><span>{t('reuseTextToken')}</span></label>{field('imageToken', 'Image API Token', 'password', t('reuseToken'))}
    <div className="ww-field"><label htmlFor="ww-config-size">{t('imageSize')}</label><select id="ww-config-size" disabled={(state.configSaving || state.configTesting)} value={config.imageSize} onChange={event => setConfig({ ...config, imageSize: event.target.value })}>{['2K','1024x1024','1536x1024','1024x1536'].map(size => <option key={size}>{size}</option>)}</select></div>
    </>}
    <p className="ww-settings-note">{t('tokenPrivacy')}</p><p className="ww-settings-note">{t('arkPlanHint')} <a href="https://docs.volcengine.com/docs/ark/agent-plan-personal-visual-models" target="_blank" rel="noreferrer">{t('officialDocs')} ↗</a></p>
    {state.connectionResult && <p className="ww-feedback ww-connection-success" role="status">{t('connectionPassed', { model: state.connectionResult.model, ms: state.connectionResult.latencyMs })}{state.connectionResult.imageGateway && (state.connectionResult.imageGateway.ok ? ` · ${t('gatewayOnline', { count: state.connectionResult.imageGateway.instances ?? '?' })}` : ` · ${t('gatewayOffline', { detail: state.connectionResult.imageGateway.detail })}`)}</p>}
    {state.error && <p className="ww-warn" role="alert">{state.error}</p>}<div className="ww-buttons"><button className="ww-primary" type="submit" disabled={(state.configSaving || state.configTesting)}>{t(state.configSaving ? 'savingSettings' : 'saveSettings')}</button><button type="button" disabled={(state.configSaving || state.configTesting)} onClick={async () => { if (await actions.saveConfig(config, { useTextTokenForImages: reuseTextToken })) { setConfig({ ...actions.getSnapshot().config }); await actions.testConnection(); } }}>{t(state.configTesting ? 'testingConnection' : 'saveAndTest')}</button><button type="button" disabled={(state.configSaving || state.configTesting)} onClick={() => setConfig({ ...config, token: '', imageToken: '', imageGatewayToken: '' })}>{t('clearTokens')}</button><button type="button" disabled={(state.configSaving || state.configTesting)} onClick={close}>{t('close')}</button></div>
  </form></dialog>;
}

function ConnectionNotice({issue,scope,busy,onRetry,t}) {
  if(!issue)return null;
  return <div className={`ww-connection-notice ww-connection-${scope}`} role="status">
    <div><strong>{t(`${scope}Unavailable`)}</strong><p>{t(`${scope}UnavailableHint`)}</p></div>
    <button type="button" disabled={busy} onClick={onRetry}>{t(busy?'retryingService':'retryService')}</button>
    <details><summary>{t('connectionDetails')}</summary><p>{issue.status?`HTTP ${issue.status}`:t(issue.code==='authentication'?'connectionAuthentication':issue.code==='timeout'?'connectionTimeout':'connectionUnavailable')}</p></details>
  </div>;
}

function DraftLibrary({state,actions,t}) {
  const [open,setOpen]=useState(false),[confirmation,setConfirmation]=useState(null),[renaming,setRenaming]=useState(null);
  const locked=state.busy||!!state.photoBusy||state.sourceBusy||!!state.resultEdit||state.draftSaving||state.draftLoading;
  const hasWork=!!state.draft||!!state.brief.trim()||state.sources.length>0||Object.values(state.input).some(value=>value.trim());
  const dirty=actions.hasUnsavedWork();
  const date=value=>new Date(value).toLocaleString(t('language'),{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  const askOpen=entry=>{if(dirty)setConfirmation({kind:'open',entry});else void actions.openDraft(entry.id);};
  const confirm=async saveFirst=>{
    const value=confirmation;if(!value)return;
    if(value.kind==='delete'){if(await actions.deleteDraft(value.entry.id,value.entry.revision))setConfirmation(null);return;}
    if(saveFirst&&!await actions.saveDraft())return;
    if(await actions.openDraft(value.entry.id,{discardChanges:true}))setConfirmation(null);
  };
  return <section className="ww-draft-library" aria-label={t('draftLibrary')}>
    <div className="ww-draft-toolbar"><div><strong>{state.savedDraftName||t('localDraftLabel')}</strong><small role="status">{state.draftSaving?t('draftSaving'):state.draftLoading?t('draftLoading'):dirty?t('draftUnsaved'):state.savedDraftAt?t('draftSavedAt',{time:date(state.savedDraftAt)}):t('draftNotSaved')}</small></div><div className="ww-buttons"><button className="ww-primary" type="button" disabled={locked||!hasWork} onClick={()=>void actions.saveDraft()}>{t('saveDraft')}</button><button type="button" disabled={locked||!hasWork} onClick={()=>void actions.saveDraft({asNew:true})}>{t('saveDraftAsNew')}</button><button type="button" aria-expanded={open} onClick={()=>{setOpen(!open);if(!open)void actions.refreshDrafts();}}>{t('draftLibrary')}{state.draftLibraryLoaded?` (${state.draftEntries.length})`:''}</button></div></div>
    {state.resultEdit&&<p className="ww-help">{t('draftFinishEdit')}</p>}
    {state.draftError&&<p role="alert" className="ww-warn">{state.draftError}</p>}
    <ConnectionNotice issue={state.draftLibraryIssue} scope="drafts" busy={state.draftLibraryLoading} onRetry={()=>void actions.refreshDrafts()} t={t}/>
    {open&&<div className="ww-draft-list"><div className="ww-draft-list-head"><p className="ww-help">{t('draftPrivacy')}</p><button type="button" disabled={state.draftLibraryLoading} onClick={()=>void actions.refreshDrafts()}>{t('refreshDrafts')}</button></div>
      {state.draftLibraryLoading&&<p role="status" className="ww-help">{t('draftLibraryLoading')}</p>}
      {!state.draftEntries.length&&!state.draftLibraryLoading&&!state.draftLibraryIssue&&state.draftLibraryLoaded&&<p className="ww-help">{t('draftLibraryEmpty')}</p>}
      {state.draftEntries.map(entry=><div className="ww-draft-row" key={entry.id} data-draft-id={entry.id}>
        {renaming?.id===entry.id?<form onSubmit={async event=>{event.preventDefault();if(await actions.renameDraft(entry.id,renaming.name,entry.revision))setRenaming(null);}}><input autoFocus type="text" aria-label={t('draftName')} value={renaming.name} maxLength={160} disabled={locked} onChange={event=>setRenaming({...renaming,name:event.target.value})}/><button type="submit" disabled={locked||!renaming.name.trim()}>{t('confirmRenameDraft')}</button><button type="button" onClick={()=>setRenaming(null)}>{t('cancelDraftAction')}</button></form>:<><div><strong>{entry.name}</strong>{entry.id===state.savedDraftId&&<span className="ww-badge">{t('currentDraft')}</span>}<small>{date(entry.updatedAt)} · {t(entry.hasArticle?'draftHasArticle':'draftMaterialsOnly')}</small></div><div className="ww-buttons"><button type="button" disabled={locked} onClick={()=>askOpen(entry)}>{t('openDraft')}</button><button type="button" disabled={locked} onClick={()=>setRenaming({id:entry.id,name:entry.name})}>{t('renameDraft')}</button><button type="button" disabled={locked} onClick={()=>setConfirmation({kind:'delete',entry})}>{t('deleteDraft')}</button></div></>}
      </div>)}
      {confirmation&&<div className="ww-draft-confirm" role="alertdialog" aria-label={t(confirmation.kind==='delete'?'deleteDraft':'openDraft')}><p>{t(confirmation.kind==='delete'?'confirmDeleteDraft':'confirmOpenDraft',{name:confirmation.entry.name})}</p><div className="ww-buttons">{confirmation.kind==='open'&&<button type="button" disabled={locked} onClick={()=>void confirm(true)}>{t('saveThenOpenDraft')}</button>}<button type="button" disabled={locked} onClick={()=>void confirm(false)}>{t(confirmation.kind==='delete'?'confirmDeleteDraftButton':'discardThenOpenDraft')}</button><button type="button" onClick={()=>setConfirmation(null)}>{t('cancelDraftAction')}</button></div></div>}
    </div>}
  </section>;
}

function Panel({ actions, t }) {
  const state = useSyncExternalStore(actions.subscribe, actions.getSnapshot, actions.getSnapshot);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const hasInput = !!state.brief.trim() || state.sources.length > 0 || state.imageMaterials.length > 0 || Object.values(state.input).some(value => value.trim());
  const hasMaterial = state.input.body.trim().length > 0 || state.sources.some(x => x.text) || state.imageMaterials.some(item=>item.caption.trim());
  const hasBody = hasMaterial || !!state.brief.trim() || state.preferences.visualReference&&state.imageMaterials.length>0;
  const longBody = state.input.body.length > MAX_BODY_LENGTH;
  const stale = state.draft !== null && state.inputVersion !== state.appliedVersion;
  const inferredOverflow = !stale && state.draft && Object.entries(FIELD_LIMITS).some(([field, limit]) => characterCount(state.draft[field]) > limit);
  const inputNotices = state.notices.filter(key => key === 'bodyRequired' || key === 'bodyTooLong');
  const submit = event => { event.preventDefault(); void actions.generate(); };
  return <div className="ww-shell"><style>{css}</style><div className="ww-page">
    <header className="ww-header"><div className="ww-topbar"><span className="ww-brand"><span className="ww-brand-icon"><Icon size={22}/></span>NOVO <b>/</b> EDITORIAL STUDIO <small>v{version}</small></span><button type="button" className="ww-config-button" disabled={state.configLoading || state.configSaving || !!state.resultEdit || state.busy || !!state.photoBusy || state.sourceBusy} onClick={() => setSettingsOpen(true)} title={state.dshDefault?.available ? t('dshDefaultOn', { provider: state.dshDefault.providerName, model: state.dshDefault.model }) : ''}><span aria-hidden="true">⚙</span> {t('apiSettings')} <i className={(state.config.token || state.config.tokenSaved || state.dshDefault?.available) && state.config.model ? 'is-connected' : ''}/></button></div>
      <div className="ww-hero"><div><span className="ww-eyebrow">{t('phase')}</span><h1>{t('heroTitle')}<span>{t('heroAccent')}</span></h1><p>{t('intro')}</p></div><div className="ww-hero-orbit" aria-hidden="true"><span/><span/><b>✦</b><i>CREATE / REFINE / INSPIRE</i></div></div>
      <div className="ww-workflow"><span><b>01</b>{t('materialStep')}</span><i>→</i><span><b>02</b>{t('directionStep')}</span><i>→</i><span><b>03</b>{t('refineStep')}</span><i>→</i><span><b>04</b>{t('handoffStep')}</span></div>
    </header>
    <DraftLibrary {...{state,actions,t}}/>
    <ConnectionNotice issue={state.configLoadIssue} scope="config" busy={state.configLoading} onRetry={()=>void actions.restoreConfig()} t={t}/>
    {state.error && !settingsOpen && <div className="ww-global-error" role="alert">{state.error}<button type="button" disabled={!!state.resultEdit || state.busy} onClick={() => setSettingsOpen(true)}>{t('apiSettings')}</button></div>}
    <GenerationProgress {...{state,actions,t}}/>
    {!settingsOpen && state.feedback?.key === 'settingsSaved' && <p className="ww-feedback ww-saved-banner" role="status">{t('settingsSaved')}</p>}
    <div className="ww-columns"><section className="ww-panel ww-editor" aria-labelledby="ww-edit-title"><div className="ww-panel-head"><div><div className="ww-section-label"><span>01</span><h2 id="ww-edit-title">{t('edit')}</h2></div><p className="ww-help">{t('editHint')}</p></div><button type="button" disabled={hasInput || !!state.resultEdit} onClick={() => actions.loadExample(examples[t('language') === 'en' ? 'en' : 'zh'])}>{t('example')} ↗</button></div>
      <form className="ww-form" onSubmit={submit}><div className="ww-field ww-brief"><label htmlFor="ww-brief">{t('articleTopic')}<span>{t('topicHint')}</span></label><textarea id="ww-brief" value={state.brief} maxLength={4000} disabled={!!state.resultEdit} rows={2} onChange={event => actions.setBrief(event.target.value)} placeholder={t('topicPlaceholder')}/></div><Sources {...{ state, actions, t }}/><Field id="body" value={state.input.body} multiline disabled={!!state.resultEdit} {...{ t, actions }}/><p className="ww-help" id="ww-body-help">{t('bodyHelp')} · {characterCount(state.input.body)} {t('characters')}</p>
        <ImageMaterials {...{state,actions,t}}/><Field id="title" value={state.input.title} disabled={!!state.resultEdit} {...{ t, actions }}/><TitleSuggestions {...{state,actions,t}}/><Field id="author" value={state.input.author} disabled={!!state.resultEdit} {...{ t, actions }}/><Field id="summary" value={state.input.summary} multiline disabled={!!state.resultEdit} {...{ t, actions }}/>
        <Preferences {...{ state, actions, t }}/>{!hasBody&&<p className="ww-help">{t('minimumMaterialHint')}</p>}{longBody && <p className="ww-warn" role="status">{t('bodyTooLong')}</p>}
        <button className="ww-primary ww-generate" type="submit" disabled={state.configLoading || !!state.configLoadIssue || state.configSaving || !hasBody || longBody || state.busy || !!state.photoBusy || !!state.resultEdit || state.sourceBusy}><span aria-hidden="true">✦</span> {t(state.busy ? 'generating' : stale ? 'regenerate' : 'generate')} <span aria-hidden="true">→</span></button>
        <button className="ww-format-original" type="button" disabled={!hasMaterial || longBody || state.busy || !!state.photoBusy || !!state.resultEdit || state.sourceBusy} onClick={() => void actions.formatOriginal()} title={t('formatOriginalHint')}>{t('formatOriginal')}</button>
        <button className="ww-format-original" type="button" disabled={!state.draft || state.busy || !!state.photoBusy || !!state.resultEdit || state.sourceBusy} onClick={() => void actions.layoutOnly()} title={t('layoutOnlyHint')}>{t('layoutOnly')}</button>
        {inputNotices.length > 0 && <ul className="ww-notices" role="status">{inputNotices.map(key => <li key={key}>{t(key)}</li>)}</ul>}{inferredOverflow && <p className="ww-warn">{t('overLimit')}</p>}
      </form><p className="ww-footnote">{t('privacy')}</p>
    </section><Preview {...{ state, actions, t }}/></div>
    <footer className="ww-page-footer"><span>NOVO EDITORIAL STUDIO</span><span>{t('footerHint')}</span></footer>
    {settingsOpen && <Settings {...{ state, actions, t }} close={() => setSettingsOpen(false)}/>}
  </div></div>;
}

export function apply(ctx) {
  const ai = createAI({ decodeImage: readArtworkFile });
  const saved = loadSettings();
  const actions = createWorkbench({ renderArtwork, readArtworkFile, renderAnimation:renderHeaderAnimation, ...ai, ...saved, persistSettings: saveSettings });
  void actions.restoreConfig();
  void actions.refreshDshDefault();
  void actions.refreshDrafts();
  ctx.effect(()=>{const warn=event=>{if(actions.hasUnsavedWork()){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},'wechat-workbench: unsaved draft reminder');
  ctx.effect(() => () => actions.dispose(), 'wechat-workbench: close page state');
  ctx.effect(() => ctx.locale.register(NS, dictionaries), 'wechat-workbench: dictionaries');
  const t = ctx.locale.bind(NS);
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL, locale: NS, inject: () => ({ actions }) }, Panel));
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 35, locale: NS, label: () => t('panel') }, Icon));
}
