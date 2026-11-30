import { parseBody, MAX_BODY_LENGTH } from './draft.js';
import {tableMarkdown} from './tables.js';

const ignored = new Set(['SCRIPT','STYLE','NOSCRIPT','IFRAME','OBJECT','EMBED','SVG','MATH','IMG','VIDEO','AUDIO','BUTTON','INPUT','LINK','META']);
const blockTags = new Set(['P','DIV','H1','H2','H3','H4','H5','H6','UL','OL','BLOCKQUOTE','PRE','FIGURE','TABLE']);
const children = node => Array.from(node.childNodes || []);
const tag = node => String(node.nodeName || '').toUpperCase();
export function editorSelection(root){
  const selection=window.getSelection();if(!selection?.anchorNode||!root.contains(selection.anchorNode)||!root.contains(selection.focusNode))return null;
  const path=node=>{const result=[];while(node!==root){result.unshift(Array.from(node.parentNode.childNodes).indexOf(node));node=node.parentNode;}return result;};
  return{anchor:path(selection.anchorNode),anchorOffset:selection.anchorOffset,focus:path(selection.focusNode),focusOffset:selection.focusOffset};
}
export function restoreEditorSelection(root,value){
  if(!value)return;const find=path=>path.reduce((node,index)=>node?.childNodes[index],root),anchor=find(value.anchor),focus=find(value.focus);if(!anchor||!focus)return;
  const limit=node=>node.nodeType===3?node.nodeValue.length:node.childNodes.length;root.focus();window.getSelection()?.setBaseAndExtent(anchor,Math.min(value.anchorOffset,limit(anchor)),focus,Math.min(value.focusOffset,limit(focus)));
}
function inline(node, depth = 0) {
  if (depth > 64) throw new Error('编辑内容层级过深，请切换 Markdown 检查正文。');
  if (node.nodeType === 3) return (node.nodeValue || '').replaceAll('\u00a0',' ');
  const name = tag(node);
  if (ignored.has(name)) return '';
  if (name === 'BR') return '\n';
  const text = children(node).map(child => inline(child,depth+1)).join('');
  if (['B','STRONG'].includes(name) && text.trim()) return `**${text}**`;
  return blockTags.has(name) || name === 'LI' ? `\n${text}\n` : text;
}

/** Accept semantic text only. Browser styles, attributes and image addresses never enter the draft. */
export function readVisualBody(root) {
  const parts = [],markers=[];
  function visit(node, depth = 0) {
    if (depth > 64) throw new Error('编辑内容层级过深，请切换 Markdown 检查正文。');
    if (node.nodeType === 3) { parts.push((node.nodeValue || '').replaceAll('\u00a0',' ')); return; }
    const name = tag(node);
    if (ignored.has(name)) return;
    if (name === 'FIGURE' && node.getAttribute?.('data-ww-illustration') === 'true') {const marker=Symbol('illustration');markers.push({id:node.getAttribute?.('data-ww-image-id')||'primary',marker});parts.push('\n\n',marker,'\n\n'); return; }
    if (name === 'BR') { parts.push('\n'); return; }
    if(name==='TABLE'){
      const rows=[];const collect=node=>{for(const child of children(node)){if(tag(child)==='TR')rows.push(child);else if(['THEAD','TBODY','TFOOT'].includes(tag(child)))collect(child);}};collect(node);
      const values=rows.map(row=>children(row).filter(cell=>['TD','TH'].includes(tag(cell))).map(cell=>inline(cell).trim()));
      if(values[0]?.length){const width=Math.max(...values.map(row=>row.length));for(const row of values)while(row.length<width)row.push('');const cells=children(rows[0]).filter(cell=>['TD','TH'].includes(tag(cell))),alignments=cells.map(cell=>{const style=cell.getAttribute?.('style')||'',match=/(?:^|;)\s*text-align:\s*(left|center|right)(?:;|$)/.exec(style);return match?.[1]||'left';});parts.push('\n\n',tableMarkdown(values[0],values.slice(1),alignments),'\n\n');}return;
    }
    if (/^H[1-6]$/.test(name)) { parts.push('\n\n', '#'.repeat(Number(name[1])), ' ', inline(node).trim(), '\n\n'); return; }
    if (name === 'UL' || name === 'OL') {
      const start = Math.max(1,Math.min(999999,Number.parseInt(node.getAttribute?.('start'),10)||1));
      const items = children(node).filter(child => tag(child) === 'LI');
      parts.push('\n\n',items.map((item,index) => `${name === 'OL' ? `${start+index}.` : '-'} ${inline(item).replace(/\n+/g,' ').trim()}`).join('\n'),'\n\n'); return;
    }
    if (name === 'BLOCKQUOTE') { parts.push('\n\n',inline(node).trim().split('\n').map(line=>`> ${line}`).join('\n'),'\n\n'); return; }
    const list = children(node), nested = list.some(child => blockTags.has(tag(child)));
    if (['P','DIV','PRE'].includes(name) && !nested) { parts.push('\n\n',inline(node).trim(),'\n\n'); return; }
    for (const child of list) visit(child,depth+1);
  }
  for (const node of children(root)) visit(node);
  const normalize = value => value.replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
  const body = normalize(parts.filter(part=>typeof part!=='symbol').join(''));
  const all = body.length <= MAX_BODY_LENGTH ? parseBody(body) : [];
  const pictures=markers.map(({id,marker})=>{const before=normalize(parts.slice(0,parts.indexOf(marker)).filter(part=>typeof part!=='symbol').join('')),blocks=before.length<=MAX_BODY_LENGTH?parseBody(before):[];return{id,after:blocks.length===all.length?null:blocks.at(-1)?.id??null};}),primary=pictures.find(picture=>picture.id==='primary');
  return{body,pictures,hasIllustration:!!primary,illustrationAfter:primary?.after??null};
}
