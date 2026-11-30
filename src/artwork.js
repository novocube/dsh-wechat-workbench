import { themeFor } from './settings.js'
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const MAX_IMAGE_SIDE = 8192
const MAX_IMAGE_PIXELS = 16 * 1024 * 1024

const COVER = { width: 940, height: 400 }
const ILLUSTRATION = { width: 960, height: 540 }
const FONT_FAMILY = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
const PALETTE = {
  paper: '#f6f3e9', white: '#fffcf4', forest: '#183c33', ink: '#152f28',
  green: '#517866', sage: '#a6b9a5', light: '#d7dfcc', rule: '#cbd4c5', brick: '#a44331',
}

const segmenter = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh', { granularity: 'grapheme' }) : null
const NO_LINE_START = /^[，。！？、：；）】》」』〉〕］？！…,.!?;:%)\]}]/u
const NO_LINE_END = /^[（【《「『〈〔［([{]/u
const WORD = /^[\p{Script=Latin}\p{Number}_]/u

function canBreak(left, right) {
  return !NO_LINE_END.test(left) && !NO_LINE_START.test(right)
    && !(WORD.test(left) && WORD.test(right))
}

/** Fit a display-only copy of the title. measure(text, fontSize) returns pixel width. */
export function layoutArtworkTitle(title, measure, {
  maxWidth = 604, maxLines = 3, fontSizes = [60, 54, 48, 42, 36],
} = {}) {
  const text = title.trim().replace(/\s+/gu, ' ')
  const glyphs = []
  const segments = segmenter ? segmenter.segment(text) : text
  // Never keep measuring invisible characters or a pasted article as a cover title.
  const maxGlyphs = 256
  let hasMore = false
  for (const item of segments) {
    if (glyphs.length === maxGlyphs) {
      hasMore = true
      break
    }
    glyphs.push(typeof item === 'string' ? item : item.segment)
  }
  for (let index = 0; index < fontSizes.length; index++) {
    const fontSize = fontSizes[index]
    const fits = value => measure(value, fontSize) <= maxWidth
    const lines = []
    let start = 0
    while (start < glyphs.length && lines.length < maxLines) {
      while (glyphs[start] === ' ') start++
      if (start === glyphs.length) break
      let end = start
      let line = ''
      while (end < glyphs.length && fits(line + glyphs[end])) line += glyphs[end++]
      if (end === start) break
      if (end < glyphs.length && glyphs[end] !== ' ') {
        // Prefer a natural break, without leaving most of the line empty.
        const min = start + Math.ceil((end - start) / 2)
        for (let split = end; split >= min; split--) {
          if (canBreak(glyphs[split - 1], glyphs[split])) {
            end = split
            break
          }
        }
      }
      lines.push(glyphs.slice(start, end).join('').trimEnd())
      start = end
    }
    if (start === glyphs.length && !hasMore) return { lines, fontSize, truncated: false }
    if (index === fontSizes.length - 1) {
      const last = lines.length ? lines.pop() : ''
      const characters = segmenter ? Array.from(segmenter.segment(last), item => item.segment) : Array.from(last)
      while (characters.length && !fits(`${characters.join('').trimEnd()}…`)) characters.pop()
      if (fits('…')) lines.push(`${characters.join('').trimEnd()}…`)
      return { lines, fontSize, truncated: true }
    }
  }
}

function abortReason(signal) {
  return signal?.reason ?? new DOMException('已取消图片处理。', 'AbortError')
}

function checkAbort(signal) {
  if (signal?.aborted) throw abortReason(signal)
}

// Browser codecs are not abortable. Reject promptly and release a bitmap that arrives late.
function withAbort(work, signal, releaseLate) {
  if (!signal) return work
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortReason(signal))
    signal.addEventListener('abort', onAbort, { once: true })
    if (signal.aborted) onAbort()
    work.then(value => {
      signal.removeEventListener('abort', onAbort)
      if (signal.aborted) releaseLate?.(value)
      else resolve(value)
    }, error => {
      signal.removeEventListener('abort', onAbort)
      reject(error)
    })
  })
}

function stroke(ctx, points, color, width = 1, closed = false) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  if (closed) ctx.closePath()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function polygon(ctx, points, color) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

function cube(ctx, x, y, size, [top, left, right]) {
  const rise = size * 0.54
  polygon(ctx, [[x, y], [x + size, y + rise], [x, y + 2 * rise], [x - size, y + rise]], top)
  polygon(ctx, [[x - size, y + rise], [x, y + 2 * rise], [x, y + 2 * rise + size], [x - size, y + rise + size]], left)
  polygon(ctx, [[x, y + 2 * rise], [x + size, y + rise], [x + size, y + rise + size], [x, y + 2 * rise + size]], right)
}

function circle(ctx, x, y, radius, color) {
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, 2 * Math.PI)
  ctx.fillStyle = color
  ctx.fill()
}

function drawCover(ctx, title, palette = PALETTE) {
  const p = palette
  ctx.fillStyle = p.paper
  ctx.fillRect(0, 0, COVER.width, COVER.height)
  ctx.strokeStyle = p.rule
  ctx.strokeRect(26.5, 26.5, 887, 347)
  ctx.fillStyle = p.forest
  ctx.fillRect(710, 27, 203, 346)
  ctx.save()
  ctx.beginPath()
  ctx.rect(710, 27, 203, 346)
  ctx.clip()
  for (let y = -55; y < 480; y += 28) {
    stroke(ctx, [[710, y], [913, y + 108]], '#305347')
  }
  cube(ctx, 826, 91, 83, [p.light, p.sage, p.green])
  cube(ctx, 762, 202, 33, ['#be6250', p.brick, '#7f392e'])
  ctx.restore()

  ctx.fillStyle = p.brick
  ctx.fillRect(67, 70, 9, 9)
  ctx.fillStyle = p.forest
  ctx.font = `600 17px ${FONT_FAMILY}`
  ctx.textBaseline = 'middle'
  ctx.fillText('公众号专刊', 88, 75)
  stroke(ctx, [[67, 325.5], [669, 325.5]], p.rule)
  ctx.fillRect(67, 325, 45, 2)

  function useFont(size) { ctx.font = `700 ${size}px ${FONT_FAMILY}` }
  const layout = layoutArtworkTitle(title, (text, size) => {
    useFont(size)
    return Math.ceil(ctx.measureText(text).width)
  })
  useFont(layout.fontSize)
  ctx.fillStyle = p.ink
  const lineHeight = layout.fontSize * 1.16
  layout.lines.forEach((line, index) => {
    ctx.fillText(line, 67, 211 + (index - (layout.lines.length - 1) / 2) * lineHeight)
  })
  return layout.truncated
}

function drawIllustration(ctx, variant, palette = PALETTE) {
  const p = palette
  ctx.fillStyle = p.paper
  ctx.fillRect(0, 0, ILLUSTRATION.width, ILLUSTRATION.height)
  ctx.fillStyle = variant === 1 ? p.forest : p.white
  ctx.fillRect(35, 35, 890, 470)
  ctx.strokeStyle = p.rule
  ctx.strokeRect(35.5, 35.5, 889, 469)
  ctx.lineJoin = 'round'
  if (variant === 0) {
    for (let x = 133; x <= 827; x += 38) {
      for (let y = 100; y <= 450; y += 38) circle(ctx, x, y, 1.4, p.rule)
    }
    ctx.beginPath()
    ctx.ellipse(501, 425, 239, 23, 0, 0, Math.PI * 2)
    ctx.fillStyle = '#e8eadc'
    ctx.fill()
    cube(ctx, 475, 85, 164, [p.light, p.sage, p.forest])
    cube(ctx, 687, 292, 61, ['#bc604e', p.brick, '#773526'])
    cube(ctx, 330, 326, 47, ['#e3e8d7', '#c6d1bb', p.green])
  } else if (variant === 1) {
    for (let x = 90; x < 885; x += 36) stroke(ctx, [[x, 82], [x, 458]], '#305347')
    for (let y = 90; y < 460; y += 36) stroke(ctx, [[90, y], [870, y]], '#305347')
    for (const radius of [174, 138, 102, 66]) {
      ctx.beginPath()
      ctx.ellipse(480, 263, radius * 1.55, radius * 0.78, -0.38, 0, 2 * Math.PI)
      ctx.strokeStyle = radius === 138 ? p.light : p.green
      ctx.lineWidth = radius === 138 ? 2.5 : 1.5
      ctx.stroke()
    }
    circle(ctx, 480, 263, 19, p.sage)
    circle(ctx, 652, 153, 14, '#c25b45')
    circle(ctx, 322, 359, 8, p.light)
  } else {
    const sheets = [[323, 288, p.light], [366, 226, p.sage], [409, 164, p.green], [452, 102, p.forest]]
    for (const [x, y, fill] of sheets) {
      const corners = [[x, y], [x + 268, y + 34], [x + 190, y + 135], [x - 78, y + 101]]
      polygon(ctx, corners, fill)
      stroke(ctx, corners, p.white, 1.4, true)
    }
    for (const y of [139, 158, 177]) stroke(ctx, [[475, y], [638, y + 21]], p.sage)
    polygon(ctx, [[446, 194], [498, 201], [489, 212], [437, 205]], '#ca6d57')
  }
  ctx.fillStyle = variant === 1 ? '#c25b45' : p.brick
  ctx.fillRect(72, 72, 24, 3)
  ctx.fillRect(864, 466, 24, 3)
}

function makeCanvas(width, height) {
  if (typeof document !== 'undefined') {
    // A detached canvas uses the browser's local system-font fallback, without UI changes.
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas
  }
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height)
  throw new Error('当前环境无法绘制图片。')
}

export async function renderArtwork({ kind, title, variant = 0, preferences, signal }) {
  checkAbort(signal)
  if (kind !== 'cover' && kind !== 'illustration') throw new Error('不支持的图片类型。')
  if (kind === 'illustration' && ![0, 1, 2].includes(variant)) throw new Error('不支持的配图样式。')
  if (kind === 'cover' && (typeof title !== 'string' || !title.trim())) throw new Error('生成封面需要标题。')
  const { width, height } = kind === 'cover' ? COVER : ILLUSTRATION
  const canvas = makeCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('当前环境无法绘制图片。')
  let truncated = false
  const theme = themeFor(preferences)
  const palette = preferences ? { ...PALETTE, paper: theme.tint, white: '#ffffff', forest: theme.color, ink: '#20253e', green: theme.color, sage: '#bfc9ec', light: '#dfe5fb', rule: '#d6ddee', brick: theme.color } : PALETTE
  if (kind === 'cover') truncated = drawCover(ctx, title, palette)
  else drawIllustration(ctx, variant, palette)
  checkAbort(signal)
  const png = typeof canvas.convertToBlob === 'function'
    ? canvas.convertToBlob({ type: 'image/png' })
    : new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  const blob = await withAbort(png, signal)
  checkAbort(signal)
  if (!blob?.size || blob.type !== 'image/png') throw new Error('无法生成 PNG 图片。')
  return {
    name: kind === 'cover' ? '公众号封面.png' : '正文配图.png',
    mime: 'image/png', blob, source: 'template', width, height, ...(truncated ? { truncated } : {}),
  }
}

const ascii = (bytes, at, text) => [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0))
const SOF_MARKERS = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

function jpegDimensions(bytes, view) {
  let i = 2
  while (i + 3 < bytes.length && bytes[i++] === 0xff) {
    while (bytes[i] === 0xff) i++
    const marker = bytes[i++]
    if (marker === 0xda || marker === 0xd9 || i + 2 > bytes.length) break
    if (marker === 0x01) continue // Standalone TEM marker.
    const length = view.getUint16(i)
    if (length < 2 || i + length > bytes.length) break
    if (SOF_MARKERS.has(marker) && length >= 8) {
      return { width: view.getUint16(i + 5), height: view.getUint16(i + 3) }
    }
    i += length
  }
  return null
}

function webpDimensions(bytes, view) {
  if (bytes.length < 20 || view.getUint32(4, true) !== bytes.length - 8) return null
  const size = view.getUint32(16, true)
  if (20 + size + (size % 2) > bytes.length) return null
  if (ascii(bytes, 12, 'VP8X') && size === 10) {
    const uint24 = at => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16)
    return { width: 1 + uint24(24), height: 1 + uint24(27) }
  }
  if (ascii(bytes, 12, 'VP8L') && size >= 5 && bytes[20] === 0x2f) {
    const bits = view.getUint32(21, true)
    if ((bits >>> 29) !== 0) return null
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) }
  }
  if (ascii(bytes, 12, 'VP8 ') && size >= 10 && (bytes[20] & 1) === 0
      && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  }
  return null
}

function checkDimensions(width, height) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    throw new Error('无法读取图片尺寸。')
  }
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    throw new Error('图片尺寸过大：最长边不得超过 8192 像素，总像素不得超过 16,777,216。')
  }
}

/** Inspect actual format and dimensions before decode; header validity alone is not decodability. */
export function inspectArtworkBytes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let mime, dimensions
  if (bytes.length >= 8 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    mime = 'image/png'
    if (bytes.length >= 33 && view.getUint32(8) === 13 && ascii(bytes, 12, 'IHDR')) {
      dimensions = { width: view.getUint32(16), height: view.getUint32(20) }
    }
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    mime = 'image/jpeg'
    dimensions = jpegDimensions(bytes, view)
  } else if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) {
    mime = 'image/webp'
    dimensions = webpDimensions(bytes, view)
  } else {
    throw new Error('仅支持 PNG、JPEG 或 WebP 图片。')
  }
  if (!dimensions) throw new Error('无法读取图片尺寸，文件可能损坏。')
  checkDimensions(dimensions.width, dimensions.height)
  return { mime, ...dimensions }
}

export async function readArtworkFile(file, { signal } = {}) {
  checkAbort(signal)
  if (!(file instanceof Blob) || !file.size) throw new Error('请选择非空图片文件。')
  if (file.size > MAX_IMAGE_BYTES) throw new Error('图片不得超过 8 MiB。')
  const bytes = await withAbort(file.arrayBuffer(), signal)
  checkAbort(signal)
  const header = inspectArtworkBytes(new Uint8Array(bytes))
  if (typeof createImageBitmap !== 'function') throw new Error('当前浏览器无法校验图片。')
  // A name or caller-provided MIME type can be wrong; use the verified byte signature.
  const blob = file.slice(0, file.size, header.mime)
  let bitmap
  try {
    bitmap = await withAbort(createImageBitmap(blob), signal, late => late.close())
  } catch {
    checkAbort(signal)
    throw new Error('图片无法解码，文件可能损坏。')
  }
  try {
    checkAbort(signal)
    const { width, height } = bitmap
    checkDimensions(width, height)
    // EXIF orientation may swap axes. Other differences indicate conflicting metadata.
    if (!(width === header.width && height === header.height)
        && !(width === header.height && height === header.width)) {
      throw new Error('图片解码后的尺寸与文件标头不符。')
    }
    const canvas = makeCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('当前浏览器无法转换图片。')
    ctx.drawImage(bitmap, 0, 0)
    const encode = (type,quality) => withAbort(typeof canvas.convertToBlob === 'function' ? canvas.convertToBlob({ type, quality }) : new Promise(resolve => canvas.toBlob(resolve,type,quality)),signal)
    let mime = header.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    let encoded = await encode(mime,0.92)
    checkAbort(signal)
    if (encoded?.size > MAX_IMAGE_BYTES && mime === 'image/png') {
      const pixels = ctx.getImageData(0,0,width,height).data
      let transparent = false
      for (let i=3;i<pixels.length;i+=4) if (pixels[i] !== 255) { transparent = true; break }
      if (!transparent) { mime = 'image/jpeg'; encoded = await encode(mime,0.92) }
    }
    if (encoded?.size > MAX_IMAGE_BYTES && mime === 'image/jpeg') encoded = await encode(mime,0.82)
    checkAbort(signal)
    if (!encoded?.size || encoded.size > MAX_IMAGE_BYTES) throw new Error('转换后的图片超过 8 MiB 或无法读取，请使用较小图片。')
    const extension = mime === 'image/jpeg' ? 'jpg' : 'png'
    const stem = typeof file.name === 'string'
      ? file.name.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/gu, '_').replace(/\.[^.]+$/u, '').trim() : ''
    const name = `${Array.from(stem).slice(0, 100).join('') || '上传图片'}.${extension}`
    return { name, mime, blob: encoded, source: 'upload', width, height }
  } finally {
    bitmap.close()
  }
}
