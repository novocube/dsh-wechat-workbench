const encoder = new TextEncoder();
const extension = '.html';
const maxBytes = 200;

/** Name the exported snapshot after its current title, within portable file limits. */
export function articleHtmlFilename(title, fallback = '公众号排版正文.html') {
  let name = typeof title === 'string' ? title.normalize('NFC') : '';
  name = name.replace(/\s+/gu, ' ').replace(/[\u0000-\u001f\u007f-\u009f]/gu, '')
    .replace(/[<>:"/\\|?*]/gu, '-').replace(/^[. ]+|[. ]+$/gu, '')
    .replace(/(?:\.html?)+$/iu, '').replace(/[. ]+$/gu, '');
  if (!name.replace(/[. _-]/gu, '')) return fallback;
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(name)) name = '_' + name;
  let shortened = '', bytes = encoder.encode(extension).length;
  for (const character of name) {
    bytes += encoder.encode(character).length;
    if (bytes > maxBytes) break;
    shortened += character;
  }
  return shortened.replace(/[. ]+$/gu, '') + extension;
}
