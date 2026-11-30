import * as encoder from 'gifenc';
const gifenc=encoder.GIFEncoder?encoder:encoder.default;
const GIFEncoder=gifenc.GIFEncoder,quantize=gifenc.quantize,applyPalette=gifenc.applyPalette;
export const CAROUSEL_STYLES=[{id:'minimal',label:'极简白底'},{id:'editorial',label:'浅色卡片'},{id:'midnight',label:'深蓝画报'}];

export const DEFAULT_HEADER_LINES = ['打造面向智能体时代的分布式智算新基建','让AI成为每一家企业真正的生产力'];
export const ANIMATION_MARKER = '【在此插入标题下方轮播动图】';
export function normalizeHeaderLines(lines) {
  if (!Array.isArray(lines) || lines.length <2||lines.length>8 || lines.some(line => typeof line !== 'string' || !line.trim() || Array.from(line.trim()).length > 64 || /[\r\n\u0000-\u001f]/u.test(line))) throw new Error('轮播动图至少两句话、最多 8 句，每句 1–64 字，不含换行。');
  return lines.map(line=>line.trim());
}
export function normalizeCarouselConfig(value){
  const raw=Array.isArray(value)?{lines:value}:value||{},mode=raw.mode==='images'?'images':'text',style=CAROUSEL_STYLES.some(item=>item.id===raw.style)?raw.style:'minimal',holdMs=Number.isInteger(raw.holdMs)&&raw.holdMs>=1000&&raw.holdMs<=5000?raw.holdMs:2000;
  if(mode==='text')return{mode,style,holdMs,lines:normalizeHeaderLines(raw.lines)};
  if(!Array.isArray(raw.images)||raw.images.length<2||raw.images.length>8)throw new Error('图片轮播需上传 2–8 张图片。');
  const captions=raw.images.map((_,i)=>{const value=raw.captions?.[i]||'';if(typeof value!=='string'||Array.from(value).length>80||/[\r\n\u0000-\u001f]/.test(value))throw new Error('每张轮播图片的说明不超过 80 字。');return value;});
  return{mode,style,holdMs,lines:[],images:raw.images,captions};
}
function extractLines(text) {
  const quoted=[...text.matchAll(/[“「"]([^”」"\n]{2,64})[”」"]/gu)].map(match=>match[1]);
  const rows=text.split(/[\n；;]/u).map(line=>line.trim().replace(/^(?:第?[1-8一二三四五六七八](?:句|帧)?[、.：:]\s*)/u,'')).filter(line=>line && !/[：:]$/.test(line) && !/^(?:轮播|动图)(?:要求|效果|上面|下面|这)|滚上|滚出|滚入|白底|黑蓝|作者|我(?:想|要)|标题(?:下|和|、)|动效|效果|不对/u.test(line));
  const candidates=quoted.length>=2?quoted:rows;
  if(candidates.length<2)return null;
  try{return normalizeHeaderLines(candidates);}catch{return null;}
}
/** Route explicit media commands to a real artifact; article discussion stays with the model. */
export function animationInstruction(instruction,{history=[],draft}={}) {
  if (/(?:移除|去掉|删除|取消).{0,12}(?:轮播|动图)/u.test(instruction)) return { remove:true };
  if (/(?:保持|保留|不改|勿改)[^。！？\n]{0,30}(?:轮播|动图|GIF)/iu.test(instruction) && !/(?:添加|插入|生成|制作|更新|改成|换成|不对)/u.test(instruction)) return null;
  const media=/(?:轮播|动图|GIF|上下滚动)/iu.test(instruction);
  const action=/(?:标题.{0,10}(?:下|后|轮播)|作者.{0,10}(?:下|后)|生成|制作|添加|插入|我要|想要|我想|改成|不对)/u.test(instruction);
  if(!media||!action||/(?:不需要|不要|不用).{0,4}(?:轮播|动图|GIF)/iu.test(instruction)) return null;
  if(/(?:图片|照片)轮播|(?:用|上传|切换|改成).{0,8}(?:图片|照片)/.test(instruction)){if(draft?.headerAnimation?.mode==='images')return{carousel:normalizeCarouselConfig(draft.headerAnimation)};return{lines:null,needsImages:true};}
  let lines=extractLines(instruction);
  if(!lines&&draft?.headerAnimation?.lines)lines=draft.headerAnimation.lines;
  if(!lines)for(const message of history.filter(x=>x.role==='user'&&/(?:轮播|动图|GIF)/iu.test(x.text)).slice().reverse()){lines=extractLines(message.text);if(lines)break;}
  return {lines:lines||null,style:/深蓝|深色/.test(instruction)?'midnight':/卡片|美观|精致/.test(instruction)?'editorial':draft?.headerAnimation?.style||'minimal'};
}
/** Only remove the old model's explicit animation implementation note, never ordinary article paragraphs. */
export function withoutAnimationNotes(draft) {
  const notes=draft.blocks.filter(block=>block.type==='quote' && /(?:动效说明|动画说明|动图轮播位)/u.test(block.lines.join('\n')) && /(?:轮播|第\s*[12一二]\s*帧)/u.test(block.lines.join('\n')));
  if(!notes.length)return draft;
  const unwanted=new Set(notes.flatMap(block=>block.lines));
  const body=draft.body.split('\n').filter(line=>!/^\s*>/.test(line)||!unwanted.has(line.replace(/^\s*>\s?/,''))).join('\n').trim();
  return body?{...draft,body}:draft;
}

export function carouselTimeline(count,holdMs=2000,steps=10){return Array.from({length:count},(_,from)=>[{from,to:(from+1)%count,offset:0,delay:holdMs},...Array.from({length:steps},(_,i)=>({from,to:(from+1)%count,offset:(i+1)/steps,delay:400/steps}))]).flat();}
export const HEADER_TIMELINE=carouselTimeline(2);
const palette=Array.from({length:256},(_,i)=>[19,41,67].map(color=>Math.round(255+(color-255)*i/255)));
export async function renderHeaderAnimation({signal,onProgress=()=>{},...raw}) {
  const config=normalizeCarouselConfig(raw),{lines,mode,style,holdMs}=config,imageMode=mode==='images',count=imageMode?config.images.length:lines.length,width=imageMode?800:960,height=imageMode?500:style==='minimal'?120:200,timeline=carouselTimeline(count,holdMs,imageMode?5:10),bitmaps=[];
  const aborted=()=>signal?.throwIfAborted();aborted();
  await globalThis.document?.fonts?.ready;aborted();
  const makeCanvas=()=>typeof OffscreenCanvas==='function'?new OffscreenCanvas(width,height):Object.assign(document.createElement('canvas'),{width,height});
  const canvas=makeCanvas();
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('当前浏览器无法生成轮播动图。');
  const font=size=>`600 ${size}px "PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`;
  const dark=style==='midnight',background=dark?'#13243e':style==='editorial'?'#f2f5ff':'#ffffff',ink=dark?'#ffffff':'#132943',accent=dark?'#9eb4ff':'#6376de';
  try{
    if(imageMode)for(const image of config.images){aborted();if(!(image?.blob instanceof Blob)||image.blob.size>8*1024**2)throw new Error('轮播图片无效或超过 8 MiB。');const bitmap=await createImageBitmap(image.blob);bitmaps.push(bitmap);aborted();}
    const pages=Array.from({length:count},(_,page)=>{
      const surface=makeCanvas(),c=surface.getContext('2d');c.fillStyle=background;c.fillRect(0,0,width,height);c.textAlign='center';c.textBaseline='middle';
      if(style!=='minimal'){c.fillStyle=accent;c.fillRect(36,imageMode?20:26,42,3);c.font=font(13);c.fillText(`${String(page+1).padStart(2,'0')} / ${String(count).padStart(2,'0')}`,width-65,imageMode?25:28);}
      c.fillStyle=ink;
      if(imageMode){const caption=config.captions[page],bitmap=bitmaps[page],availableHeight=height-(caption?110:64),scale=Math.min((width-48)/bitmap.width,availableHeight/bitmap.height),w=bitmap.width*scale,h=bitmap.height*scale;c.drawImage(bitmap,(width-w)/2,44+(availableHeight-h)/2,w,h);if(caption){let size=24;c.font=font(size);const wrap=()=>{const rows=[];let row='';for(const char of caption){if(row&&c.measureText(row+char).width>width-64){rows.push(row);row=char;}else row+=char;}if(row)rows.push(row);return rows;};let rows=wrap();while(rows.length>2&&size>14){c.font=font(--size);rows=wrap();}rows.forEach((line,i)=>c.fillText(line,width/2,height-36+(i-(rows.length-1)/2)*(size+6)));}}
      else if(style==='minimal'){let size=38;c.font=font(size);while(size>14&&c.measureText(lines[page]).width>width-64)c.font=font(--size);if(c.measureText(lines[page]).width>width-64)throw new Error('轮播文字较长，请选择浅色卡片样式或缩短文字。');c.fillText(lines[page],width/2,height/2);}
      else{let size=36;c.font=font(size);const wrap=()=>{const rows=[];let current='';for(const char of lines[page]){if(current&&c.measureText(current+char).width>width-112){rows.push(current);current=char;}else current+=char;}if(current)rows.push(current);return rows;};let rows=wrap();while(rows.length>2&&size>22){c.font=font(--size);rows=wrap();}rows.forEach((line,i)=>c.fillText(line,width/2,height/2+12+(i-(rows.length-1)/2)*(size+14)));}
      return surface;
    });
    const gif=GIFEncoder();for(let frame=0;frame<timeline.length;frame++){
      aborted();const {from,to,offset,delay}=timeline[frame],step=!imageMode&&style==='minimal'?76:height,eased=offset*offset*(3-2*offset);ctx.fillStyle=background;ctx.fillRect(0,0,width,height);ctx.save();if(!imageMode&&style==='minimal'){ctx.beginPath();ctx.rect(24,22,width-48,76);ctx.clip();}ctx.drawImage(pages[from],0,-eased*step);if(offset>0)ctx.drawImage(pages[to],0,(1-eased)*step);ctx.restore();
      const rgba=ctx.getImageData(0,0,width,height).data;let colors,index;if(!imageMode&&style==='minimal'){colors=palette;index=new Uint8Array(width*height);for(let i=0;i<index.length;i++)index[i]=Math.max(0,Math.min(255,Math.round((255-rgba[i*4])*255/236)));}else{colors=quantize(rgba,128);index=applyPalette(rgba,colors);}
      gif.writeFrame(index,width,height,{palette:colors,repeat:0,delay,dispose:1});onProgress({completed:frame+1,total:timeline.length});await new Promise(resolve=>setTimeout(resolve,0));
      if(gif.bytesView().length>8*1024**2)throw new Error('轮播动图超过 8 MiB，请减少图片数量或换用较小图片。');
    }
    aborted();gif.finish();const blob=new Blob([gif.bytes()],{type:'image/gif'});if(blob.size>8*1024**2)throw new Error('轮播动图超过 8 MiB。');return{...config,blob,mime:'image/gif',name:'标题下方轮播动图.gif',source:'animation',width,height,frames:timeline.length,durationMs:count*(holdMs+400)};
  }finally{bitmaps.forEach(bitmap=>bitmap.close());}
}
