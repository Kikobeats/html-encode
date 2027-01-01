'use strict'

const jschardet = require('jschardet')
const isBuffer = require('is-buffer')
const iconv = require('iconv-lite')
const charset = require('charset')

// jschardet 4 names UTF-8 with a BOM `UTF-8-SIG`. That is UTF-8; iconv-lite has no such codec.
const ICONV_ALIASES = {
  'utf-8-sig': 'utf-8'
}

const UTF16_WITHOUT_BYTE_ORDER = iconv.getCodec('utf-16')
const UTF16_BYTE_ORDER_MARK = 0xfeff
const UTF16_SWAPPED_BYTE_ORDER_MARK = 0xfffe
const UTF16_BYTES_TO_INSPECT = 200

const inferredEncoding = content => {
  const detected = jschardet.detect(content)
  const encoding = detected && toIconvName(detected.encoding)
  // jschardet 4 can name codecs iconv-lite does not ship (HZ-GB-2312, cp500, …).
  // Skip those so the caller falls back to the target encoding instead of throwing.
  if (encoding && iconv.encodingExists(encoding)) return encoding
}

const toIconvName = encoding => {
  if (!encoding) return encoding
  return ICONV_ALIASES[encoding.toLowerCase()] || encoding
}

const isBigEndian = content => {
  const firstCodeUnit = (content[0] << 8) | content[1]
  if (firstCodeUnit === UTF16_BYTE_ORDER_MARK) return true
  if (firstCodeUnit === UTF16_SWAPPED_BYTE_ORDER_MARK) return false

  const end = Math.min(content.length, UTF16_BYTES_TO_INSPECT) - 1
  let bigEndianLead = 0
  for (let index = 0; index < end; index += 2) {
    bigEndianLead += (content[index] === 0) - (content[index + 1] === 0)
  }
  return bigEndianLead > 0
}

// iconv-lite 1 decodes `utf-16` as little-endian whatever the bytes say; this is the guess 0.7 made.
const withByteOrder = (encoding, content) =>
  iconv.getCodec(encoding) === UTF16_WITHOUT_BYTE_ORDER && isBigEndian(content)
    ? 'utf-16be'
    : encoding

module.exports = targetEncoding => {
  if (!iconv.encodingExists(targetEncoding)) {
    throw new TypeError(`Target encoding '${targetEncoding}' not supported.`)
  }

  const getEncoding = (content, contentType) =>
    toIconvName(charset({ 'content-type': contentType }, content)) ||
    inferredEncoding(content) ||
    targetEncoding

  return (buffer, contentType) => {
    if (!isBuffer(buffer)) throw new TypeError('content should be a buffer.')
    return iconv.decode(buffer, withByteOrder(getEncoding(buffer, contentType), buffer))
  }
}
