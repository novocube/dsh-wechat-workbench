export function splitTableRow(raw){
  const source=raw.trim(),cells=[];let cell='',pipes=0;
  for(let i=0;i<source.length;i++){
    if(source[i]==='\\'&&['|','\\'].includes(source[i+1])){cell+=source[++i];continue;}
    if(source[i]==='|'){cells.push(cell.trim());cell='';pipes++;}else cell+=source[i];
  }
  cells.push(cell.trim());if(source.startsWith('|'))cells.shift();if(source.endsWith('|')&&cells.at(-1)==='')cells.pop();
  return pipes?cells.map(value=>value.replace(/<br\s*\/?>/gi,'\n')):null;
}
export function markdownTableAt(lines,index){
  const headers=splitTableRow(lines[index]),delimiter=splitTableRow(lines[index+1]||'');
  if(!headers?.length||!delimiter||headers.length!==delimiter.length||!delimiter.every(cell=>/^:?-{3,}:?$/.test(cell)))return null;
  const alignments=delimiter.map(cell=>cell.startsWith(':')&&cell.endsWith(':')?'center':cell.endsWith(':')?'right':'left'),rows=[];let end=index+1;
  for(let i=index+2;i<lines.length;i++){
    if(!lines[i].trim())break;const row=splitTableRow(lines[i]);if(!row)break;
    if(row.length>headers.length)break;while(row.length<headers.length)row.push('');rows.push(row);end=i;
  }
  return{end,block:{type:'table',headers,alignments,rows,lines:[headers,...rows].map(row=>row.join('\t'))}};
}
export function tableMarkdown(headers,rows,alignments=[]){
  const cell=value=>value.replaceAll('\\','\\\\').replaceAll('|','\\|').replace(/\r?\n/g,'<br>').trim();
  const row=values=>`| ${values.map(cell).join(' | ')} |`;
  return[row(headers),row(headers.map((_,i)=>alignments[i]==='center'?':---:':alignments[i]==='right'?'---:':'---')),...rows.map(row)].join('\n');
}
