'use strict'

const jschardet = require('jschardet')
const isBuffer = require('is-buffer')
const iconv = require('iconv-lite')
const charset = require('charset')

// jschardet 4 names UTF-8 with a BOM `UTF-8-SIG`. That is UTF-8; iconv-lite has no such codec.
const ICONV_ALIASES = {
  'utf-8-sig': 'utf-8'
}

const UTF16_WITHOUT_BYTE_ORDER = /^utf[-_]?16$/i
const UTF16_BYTE_ORDER_MARK = 0xfeff
const UTF16_LESS_THAN_SIGN = 0x003c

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

const isBigEndianHtml = content => {
  if (content.length < 2) return false
  const firstCodeUnit = content.readUInt16BE(0)
  return firstCodeUnit === UTF16_BYTE_ORDER_MARK || firstCodeUnit === UTF16_LESS_THAN_SIGN
}

// iconv-lite 1 always decodes `utf-16` as little-endian, even after a big-endian BOM.
const withByteOrder = (encoding, content) =>
  UTF16_WITHOUT_BYTE_ORDER.test(encoding) && isBigEndianHtml(content) ? 'utf-16be' : encoding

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
