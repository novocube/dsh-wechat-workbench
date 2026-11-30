import { themeFor } from './settings.js';
import { ANIMATION_MARKER } from './animation.js';
import {markdownTableAt} from './tables.js';
export const MAX_BODY_LENGTH = 80_000;
export const FIELD_LIMITS = Object.freeze({ title: 32, author: 16, summary: 120 });
export const IMAGE_MARKER = '【在此插入正文配图】';
export const EMPTY_INPUT = Object.freeze({ title: '', author: '', summary: '', body: '' });

const escapeHTML = (value) => value.replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const bold = /\*\*([^*\r\n]+)\*\*/g;
const textOf = (value) => value.replace(bold, '$1');
const htmlOf = (value) => escapeHTML(value).replace(bold, '<strong>$1</strong>').replaceAll('\n', '<br>');
export const characterCount = (value) => Array.from(value).length;
const excerpt = (value, max) => {
  const chars = Array.from(value.trim().replace(/\s+/gu, ' '));
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
};

function classify(line) {
  const heading = /^\s{0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(line);
  if (heading) return { type: 'heading', level: heading[1].length, text: heading[2] };
  const item = /^\s{0,3}([-+*]|\d{1,6}[.)])[ \t]+(.+?)\s*$/.exec(line);
  if (item) return { type: 'list', ordered: /^\d/.test(item[1]), number: Number.parseInt(item[1], 10), text: item[2] };
  const quote = /^\s{0,3}>[ \t]?(.*)$/.exec(line);
  if (quote) return { type: 'quote', text: quote[1] };
  return { type: 'paragraph', text: line.trim() };
}

/** Parse a conservative Markdown subset into data, never raw HTML. */
export function parseBody(source) {
  if (typeof source !== 'string' || source.length > MAX_BODY_LENGTH) throw new RangeError('body-too-long');
  const result = [];
  let pending;
  let fence = null;
  const sourceLines=source.replace(/\r\n?/g,'\n').split('\n');
  for (let index=0;index<sourceLines.length;index++) {
    const raw=sourceLines[index];
    const fenceLine = /^\s{0,3}(`{3,}|~{3,})(.*)$/.exec(raw);
    if (fence) {
      fence.lines.push(raw);
      if (fenceLine && fenceLine[1][0] === fence.mark && fenceLine[1].length >= fence.length && !fenceLine[2].trim()) {
        fence = null;
      }
      continue;
    }
    if (fenceLine) {
      pending = undefined;
      fence = { type: 'literal', mark: fenceLine[1][0], length: fenceLine[1].length, lines: [raw] };
      result.push(fence);
      continue;
    }
    if (!raw.trim()) {
      pending = undefined;
      continue;
    }
    const table=markdownTableAt(sourceLines,index);
    if(table){pending=undefined;result.push(table.block);index=table.end;continue;}
    const node = classify(raw);
    if (node.type === 'heading') {
      pending = undefined;
      result.push({ ...node, lines: [node.text] });
      continue;
    }
    // Ordered lists preserve factual numbering, including skipped numbers.
    const canAppend = pending?.type === node.type && (node.type !== 'list'
      || (pending.ordered === node.ordered && (!node.ordered || node.number === pending.start + pending.lines.length)));
    if (canAppend) {
      pending.lines.push(node.text);
    } else {
      pending = { type: node.type, ...(node.type === 'list' ? { ordered: node.ordered, start: node.ordered ? node.number : null } : {}), lines: [node.text] };
      result.push(pending);
    }
  }
  return result.map((block, index) => {
    const base = { id: `b${index + 1}`, type: block.type, lines: block.lines };
    if (block.type === 'heading') return { ...base, level: block.level };
    if (block.type === 'list') return { ...base, ordered: block.ordered, start: block.start };
    if(block.type==='table')return{...base,headers:block.headers,alignments:block.alignments,rows:block.rows};
    return base;
  });
}

export function firstParagraphId(blocks) {
  return blocks.find((block) => block.type === 'paragraph')?.id ?? null;
}

export function createDraft(input, revision) {
  const blocks = parseBody(input.body);
  if (!blocks.length) throw new TypeError('empty-body');
  const first = blocks.find((block) => block.type === 'heading') ?? blocks[0];
  const title = input.title.trim() || excerpt(textOf(first.lines[0]), FIELD_LIMITS.title);
  const summaryBlock = blocks.find((block) => block.type === 'paragraph') ?? blocks[0];
  const summary = input.summary.trim() || excerpt(textOf(summaryBlock.lines.join(' ')), FIELD_LIMITS.summary);
  return {
    schemaVersion: 1, revision, templateId: 'novo-editorial-v1', title, summary, author: input.author.trim(),
    body: input.body, blocks, cover: null, illustration: null, illustrationAfter: firstParagraphId(blocks),
  };
}

const styles = Object.freeze({
  body: 'color:#252b2a;font-size:16px;line-height:1.8;word-break:break-word;overflow-wrap:anywhere',
  heading: 'color:#174d47;line-height:1.45;font-weight:700;margin:24px 0 8px',
  paragraph: 'margin:0 0 14px;line-height:1.85',
  list: 'margin:0 0 14px;padding-left:1.5em;line-height:1.8',
  item: 'margin:0 0 4px',
  quote: 'margin:12px 0 18px;padding:8px 12px;border-left:3px solid #39827a;background-color:#edf5f1;color:#254842',
  marker: 'margin:10px 0 16px;color:#80523b;font-size:14px',
  image: 'display:block;width:100%;max-width:100%;height:auto;margin:8px 0 16px;border-radius:4px',
});

function blockHTML(block, theme) {
  const headingStyle = styles.heading.replace("#174d47", theme.color);
  const quoteStyle = styles.quote.replace("#39827a", theme.color).replace("#edf5f1", theme.tint);
  const { lines, type } = block;
  if (type === 'heading') {
    const level = Math.max(2, Math.min(6, block.level));
    return `<h${level} style="${headingStyle};font-size:${level === 2 ? 20 : level === 3 ? 18 : 16}px">${htmlOf(lines[0])}</h${level}>`;
  }
  if (type === 'list') {
    const tag = block.ordered ? 'ol' : 'ul';
    const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : '';
    return `<${tag}${start} style="${styles.list}">${lines.map((line) => `<li style="${styles.item}">${htmlOf(line)}</li>`).join('')}</${tag}>`;
  }
  if (type === 'quote') return `<blockquote style="${quoteStyle}">${htmlOf(lines.join('\n'))}</blockquote>`;
  if(type==='table'){
    const shortLabel=block.headers.length===2&&Math.max(...[block.headers,...block.rows].map(row=>Array.from(row[0]).length))<=8;
    const cell=(text,i,header)=>`<${header?'th':'td'}${header?' scope="col"':''} style="border:1px solid #dfe4ef;padding:10px 12px;text-align:${block.alignments[i]||'left'};vertical-align:top;overflow-wrap:anywhere;word-break:break-word;${shortLabel?`width:${i===0?28:72}%;`:''}${header?`background:${theme.tint};color:${theme.color};font-weight:600;`:''}">${htmlOf(text)}</${header?'th':'td'}>`;
    return `<table style="width:100%;table-layout:fixed;border-collapse:collapse;margin:16px 0 22px;font-size:14px;line-height:1.7"><thead><tr>${block.headers.map((text,i)=>cell(text,i,true)).join('')}</tr></thead><tbody>${block.rows.map((row,index)=>`<tr style="background:${index%2?'#f8faff':'#ffffff'}">${row.map((text,i)=>cell(text,i,false)).join('')}</tr>`).join('')}</tbody></table>`;
  }
  const contents = type === 'literal' ? escapeHTML(lines.join('\n')).replaceAll('\n', '<br>') : htmlOf(lines.join('\n'));
  return `<p style="${styles.paragraph}${type === 'literal' ? ';white-space:pre-wrap' : ''}">${contents}</p>`;
}

function blockText(block) {
  if (block.type === 'list') {
    return block.lines.map((line, index) => `${block.ordered ? `${block.start + index}.` : '•'} ${textOf(line)}`).join('\n');
  }
  if (block.type === 'literal') return block.lines.join('\n');
  return textOf(block.lines.join('\n'));
}

export function articlePictures(draft){return[...(draft?.illustration?[{id:'primary',asset:draft.illustration,after:draft.illustrationAfter}]:[]),...(draft?.extraIllustrations||[])];}
function compose(draft, renderBlock, images=[]) {
  const output = [];
  const inserted=new Set();
  for (const block of draft.blocks) {
    output.push(renderBlock(block));
    for(const image of images)if(block.id===image.after){output.push(image.content);inserted.add(image.id);}
  }
  for(const image of images)if(!inserted.has(image.id))output.push(image.content);
  return output;
}

/** The only difference between phone preview and handoff is the illustration node. */
export function renderBody(draft, { marker = IMAGE_MARKER, imageURL,imageURLs={}, imageAlt = '', includeHeaderMarker = true } = {}) {
  const illustrations=articlePictures(draft).map((picture,index)=>{const url=imageURLs[picture.id]||(picture.id==='primary'?imageURL:null),safe=typeof url==='string'&&(/^blob:[^\s<>"']+$/u.test(url)||/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/u.test(url));return{...picture,content:safe?`<img src="${escapeHTML(url)}" alt="${escapeHTML(imageAlt)}" style="${styles.image}">`:`<p style="${styles.marker}">${escapeHTML(index?marker.replace('】',` ${index+1}】`):marker)}</p>`};});
  const animation=draft.headerAnimation&&includeHeaderMarker?`<p style="${styles.marker}">${ANIMATION_MARKER}</p>`:'';
  return `<div style="${styles.body}">${animation}${compose(draft, block => blockHTML(block, themeFor(draft.preferences)), illustrations).join('')}</div>`;
}

/** Controlled figure markup is used only inside the in-app visual editor. */
export function renderEditableBody(draft, { imageURL,imageURLs={}, imageAlt = '' } = {}) {
  const figures=articlePictures(draft).map((picture,index)=>{const url=imageURLs[picture.id]||(picture.id==='primary'?imageURL:null),safe=typeof url==='string'&&/^blob:[^\s<>"']+$/u.test(url);return{...picture,content:`<figure data-ww-illustration="true" data-ww-image-id="${escapeHTML(picture.id)}" contenteditable="false" class="ww-edit-figure">${safe?`<img src="${escapeHTML(url)}" alt="${escapeHTML(imageAlt)}" style="${styles.image}">`:''}<figcaption>${escapeHTML(imageAlt)} ${index+1}</figcaption></figure>`};});
  return compose(draft,block=>blockHTML(block,themeFor(draft.preferences)),figures).join('');
}

export function clipboardPayload(draft, marker = IMAGE_MARKER) {
  return {
    html: renderBody(draft, { marker }),
    text: [...(draft.headerAnimation?[ANIMATION_MARKER]:[]),...compose(draft,blockText,articlePictures(draft).map((picture,index)=>({...picture,content:index?marker.replace('】',` ${index+1}】`):marker})))].join('\n\n'),
  };
}

/** Legacy text/marker handoff. The app downloads the embedded-media document in export.js. */
export function htmlDocument(draft, marker = IMAGE_MARKER, lang = 'zh-CN') {
  return `<!doctype html>\n<html lang="${lang === 'en' ? 'en' : 'zh-CN'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHTML(draft.title)}</title><body style="max-width:680px;margin:32px auto;padding:0 18px">${renderBody(draft, { marker })}</body></html>\n`;
}

export function moveIllustration(draft, blockId) {
  return { ...draft, illustrationAfter: draft.blocks.some((block) => block.id === blockId) ? blockId : null };
}
