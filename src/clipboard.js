export async function copyRich(payload, clipboard = globalThis.navigator?.clipboard, Item = globalThis.ClipboardItem) {
  if (typeof clipboard?.write !== 'function' || typeof Item !== 'function') {if(payload?.catch)payload.catch(()=>{});throw new Error('rich-clipboard-unavailable');}
  if (typeof Item.supports === 'function' && !Item.supports('text/html')) {if(payload?.catch)payload.catch(()=>{});throw new Error('rich-clipboard-unavailable');}
  const blob=(key,type)=>payload?.then?payload.then(value=>new Blob([value[key]],{type})):new Blob([payload[key]],{type});
  await clipboard.write([new Item({
    'text/html': blob('html','text/html'),
    'text/plain': blob('text','text/plain'),
  })]);
}

export async function copyText(text, clipboard = globalThis.navigator?.clipboard) {
  if (typeof clipboard?.writeText !== 'function') throw new Error('clipboard-unavailable');
  await clipboard.writeText(text);
}
