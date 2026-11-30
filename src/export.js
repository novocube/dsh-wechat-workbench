import {renderBody,clipboardPayload,articlePictures} from './draft.js';
import {assetDataURL} from './saved-drafts.js';
const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const image=(url,alt)=>url?`<img src="${url}" alt="${escape(alt)}" style="display:block;width:100%;max-width:100%;height:auto;margin:0 0 20px">`:'';
/** Build one self-contained snapshot shared by rich copy and offline HTML. */
export async function completeArticle(draft){
  const pictures=articlePictures(draft),[cover,illustrations,animation]=await Promise.all([assetDataURL(draft.cover),Promise.all(pictures.map(picture=>assetDataURL(picture.asset))),assetDataURL(draft.headerAnimation,true)]),imageURLs=Object.fromEntries(pictures.map((picture,index)=>[picture.id,illustrations[index]]));
  const header=`<header><h1 style="font-size:26px;line-height:1.5;color:#202942;margin:0 0 12px">${escape(draft.title)}</h1>${draft.author?`<p style="font-size:14px;color:#788197;margin:0 0 16px">${escape(draft.author)}</p>`:''}</header>`;
  const summary=draft.summary?`<p style="font-size:14px;color:#788197;margin:0 0 20px">${escape(draft.summary)}</p>`:'';
  return{html:`<article style="color:#252b2a;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;font-size:16px;line-height:1.85;overflow-wrap:anywhere">${image(cover,'文章封面')}${header}${image(animation,'标题下方轮播动图')}${summary}${renderBody(draft,{imageURLs,imageAlt:'正文配图',includeHeaderMarker:false})}</article>`,text:[draft.title,draft.author,draft.summary,clipboardPayload({...draft,illustration:null,extraIllustrations:[],headerAnimation:null}).text].filter(Boolean).join('\n\n')};
}
const COPY_SCRIPT=`(()=>{
const article=document.getElementById('article'),status=document.getElementById('copy-status');
function select(){const range=document.createRange();range.selectNodeContents(article);const s=window.getSelection();s.removeAllRanges();s.addRange(range);}
document.getElementById('select-article').addEventListener('click',()=>{select();status.textContent='已选中图文，请按系统复制快捷键。';});
document.getElementById('copy-article').addEventListener('click',async()=>{
try{if(navigator.clipboard?.write&&window.ClipboardItem){await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([article.innerHTML],{type:'text/html'}),'text/plain':new Blob([article.innerText],{type:'text/plain'})})]);}
else{select();const handler=event=>{event.preventDefault();event.clipboardData.setData('text/html',article.innerHTML);event.clipboardData.setData('text/plain',article.innerText);};document.addEventListener('copy',handler);let ok;try{ok=document.execCommand('copy');}finally{document.removeEventListener('copy',handler);}if(!ok)throw new Error();}
status.textContent='已复制完整图文（含标题、作者和图片）。粘贴后请核对图片与 GIF。';}
catch{select();status.textContent='浏览器未完成复制，已选中图文，请按系统复制快捷键。';}
});})();`;
export async function completeDocument(draft,lang='zh-CN'){
  const payload=await completeArticle(draft),digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(COPY_SCRIPT))),hash=btoa(String.fromCharCode(...digest));
  return `<!doctype html><html lang="${lang==='en'?'en':'zh-CN'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-${hash}'; base-uri 'none'; form-action 'none'"><title>${escape(draft.title)}</title><style>body{margin:0;background:#f4f6fb;color:#25304b;font:14px/1.7 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}.toolbar{position:sticky;top:0;background:#fff;border-bottom:1px solid #e1e5ef;padding:14px 20px;z-index:1}button{border:1px solid #d5daeb;border-radius:7px;background:white;color:#3e48a6;padding:9px 14px;cursor:pointer;margin-right:8px}button:first-child{background:#5a60d5;color:#fff}.toolbar p{margin:6px 0 0;font-size:12px;color:#6e7893}#article{max-width:720px;margin:28px auto;padding:28px;background:white;border-radius:10px;box-sizing:border-box}img{max-width:100%}@media(max-width:600px){#article{margin:12px;padding:18px}.toolbar{padding:10px 12px}}</style></head><body><div class="toolbar"><button id="copy-article" type="button">一键复制完整图文</button><button id="select-article" type="button">选中图文</button><p id="copy-status" role="status">图片和轮播 GIF 已包含在本文件中。公众号可能过滤粘贴图片，请在后台预览核对；封面也可单独上传。</p></div><main id="article">${payload.html}</main><script>${COPY_SCRIPT}</script></body></html>`;
}
