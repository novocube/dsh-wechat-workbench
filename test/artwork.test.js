import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectArtworkBytes, layoutArtworkTitle, MAX_IMAGE_BYTES, readArtworkFile, renderArtwork } from '../src/artwork.js'

// Fixtures model headers only; acceptance still requires a browser decoder.
function pngHeader(width, height) {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return bytes
}

function jpegHeader(width, height, marker = 0xc0) {
  return Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0x11, 0x22,
    0xff, 0xff, marker, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1,
    1, 0x11, 0, 0xff, 0xd9)
}

function webpHeader(kind, payload) {
  const bytes = new Uint8Array(20 + payload.length + (payload.length % 2))
  const encoder = new TextEncoder()
  bytes.set(encoder.encode('RIFF'))
  bytes.set(encoder.encode(`WEBP${kind}`), 8)
  const view = new DataView(bytes.buffer)
  view.setUint32(4, bytes.length - 8, true)
  view.setUint32(16, payload.length, true)
  bytes.set(payload, 20)
  return bytes
}

test('PNG uses its actual signature and the big-endian dimensions in IHDR', () => {
  const png = pngHeader(940, 400)
  const backing = new Uint8Array(png.length + 7)
  backing.set(png, 4)
  assert.deepEqual(inspectArtworkBytes(backing.subarray(4, 4 + png.length)), {
    mime: 'image/png', width: 940, height: 400,
  })
  png[12] = 0
  assert.throws(() => inspectArtworkBytes(png), /文件可能损坏/u)
})

test('JPEG follows segment lengths and recognizes baseline and progressive SOF', () => {
  for (const marker of [0xc0, 0xc2]) {
    assert.deepEqual(inspectArtworkBytes(jpegHeader(640, 480, marker)), {
      mime: 'image/jpeg', width: 640, height: 480,
    })
  }
  assert.throws(() => inspectArtworkBytes(jpegHeader(640, 480).subarray(0, 17)), /文件可能损坏/u)
})

test('WebP reads lossy, lossless, and extended dimensions and checks RIFF bounds', () => {
  const lossless = (1 << 28) | ((96 - 1) << 14) | (128 - 1)
  const parts = [
    [webpHeader('VP8 ', [0, 0, 0, 0x9d, 1, 0x2a, 128, 0, 96, 0]), 128, 96],
    [webpHeader('VP8L', [0x2f, lossless & 255, (lossless >>> 8) & 255, (lossless >>> 16) & 255, lossless >>> 24]), 128, 96],
    [webpHeader('VP8X', [0, 0, 0, 0, 127, 1, 0, 95, 1, 0]), 384, 352],
  ]
  for (const [bytes, width, height] of parts) {
    assert.deepEqual(inspectArtworkBytes(bytes), { mime: 'image/webp', width, height })
    assert.throws(() => inspectArtworkBytes(bytes.subarray(0, -1)), /文件可能损坏/u)
  }
})

test('rejects SVG, short signatures, and dimensions above the side or pixel limits', () => {
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
  assert.throws(() => inspectArtworkBytes(svg), /仅支持/u)
  assert.throws(() => inspectArtworkBytes(pngHeader(1, 1).slice(0, 8)), /文件可能损坏/u)
  assert.throws(() => inspectArtworkBytes(pngHeader(0, 10)), /无法读取图片尺寸/u)
  assert.throws(() => inspectArtworkBytes(pngHeader(8193, 1)), /尺寸过大/u)
  assert.throws(() => inspectArtworkBytes(jpegHeader(4097, 4096)), /尺寸过大/u)
  assert.deepEqual(inspectArtworkBytes(pngHeader(8192, 2048)), { mime: 'image/png', width: 8192, height: 2048 })
})

const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
const measure = (value, fontSize) => [...graphemes.segment(value)].length * fontSize

test('wrapper prefers Chinese punctuation and Latin word boundaries', () => {
  const options = { maxWidth: 50, maxLines: 3, fontSizes: [10] }
  assert.deepEqual(layoutArtworkTitle('  创新成果展， 即将开幕  ', measure, options), {
    lines: ['创新成果', '展， 即将', '开幕'], fontSize: 10, truncated: false,
  })
  assert.deepEqual(layoutArtworkTitle('中文 ABC 中文', measure, options).lines, ['中文', 'ABC 中', '文'])
})

test('layout reduces font size before truncating, and keeps grapheme clusters intact', () => {
  const options = { maxWidth: 40, maxLines: 2, fontSizes: [20, 10] }
  assert.deepEqual(layoutArtworkTitle('科技开放日报名', measure, options), {
    lines: ['科技开放', '日报名'], fontSize: 10, truncated: false,
  })
  const family = '👩‍👩‍👧‍👦'
  const result = layoutArtworkTitle(`活动${family}日期时间地点介绍`, measure, options)
  assert.deepEqual(result, { lines: [`活动${family}日`, '期时间…'], fontSize: 10, truncated: true })
  assert.ok(result.lines.every(line => measure(line, result.fontSize) <= options.maxWidth))
  assert.equal(layoutArtworkTitle('中'.repeat(257), () => 0, options).truncated, true)
})

test('upload rejects empty, oversize, and unsupported payloads before browser decoding', async () => {
  assert.equal(MAX_IMAGE_BYTES, 8 * 1024 * 1024)
  await assert.rejects(readArtworkFile(new Blob()), /非空图片/u)
  await assert.rejects(readArtworkFile(new Blob([new Uint8Array(MAX_IMAGE_BYTES + 1)])), /8 MiB/u)
  await assert.rejects(readArtworkFile(new Blob(['<svg/>'], { type: 'image/png' })), /仅支持/u)
})

test('invalid render inputs and pre-aborted work fail without accessing a canvas', async () => {
  const signal = AbortSignal.abort()
  await assert.rejects(renderArtwork({ kind: 'cover', title: '活动', signal }), { name: 'AbortError' })
  await assert.rejects(readArtworkFile(new Blob([pngHeader(1, 1)]), { signal }), { name: 'AbortError' })
  await assert.rejects(renderArtwork({ kind: 'banner', title: '活动' }), /图片类型/u)
  await assert.rejects(renderArtwork({ kind: 'cover', title: '\n ' }), /需要标题/u)
  await assert.rejects(renderArtwork({ kind: 'illustration', variant: 3 }), /配图样式/u)
})

test('cancellation is observed after an asynchronous local file read has begun', async () => {
  let finish
  class PendingBlob extends Blob {
    arrayBuffer() { return new Promise(resolve => { finish = resolve }) }
  }
  const controller = new AbortController()
  const bytes = pngHeader(1, 1)
  const pending = readArtworkFile(new PendingBlob([bytes]), { signal: controller.signal })
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  finish(bytes.buffer)
})
