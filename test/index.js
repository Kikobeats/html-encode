'use strict'

const test = require('ava').default
const jschardet = require('jschardet')
const path = require('path')
const fs = require('fs')

const fixture = name => fs.readFileSync(path.join(__dirname, '/fixtures/', name))

const toUTF8 = require('..')('utf-8')

test('Shift-JIS', t => {
  const buffer = fixture('51242_54045.html')
  const output = toUTF8(buffer, 'text/html')
  t.true(output.includes('或る日の小せん'))
})

test('Windows-1250', t => {
  const buffer = fixture('rp.pl.html')
  const output = toUTF8(buffer, 'windows-1250')
  t.true(output.includes('majątków'))
})

test('UTF-8', t => {
  const buffer = fixture('utf8.with.meta.html')
  const output = toUTF8(buffer, 'text/html')
  t.true(output.includes('日本語'))
})

test('inferred', t => {
  const buffer = fixture('shiftjis.no.meta.html')
  const output = toUTF8(buffer, 'text/html')
  t.true(output.includes('次常用國字標準字體表'))
})

test('UTF-8 with BOM and no charset hint', t => {
  const buffer = Buffer.concat([
    Buffer.from([0xef, 0xbb, 0xbf]),
    Buffer.from('<html><body>日本語</body></html>')
  ])
  const output = toUTF8(buffer, 'text/html')
  t.true(output.includes('日本語'))
  t.false(output.startsWith('\uFEFF'))
})

test('throws when the declared charset is unknown to iconv', t => {
  const buffer = Buffer.from('<html>hello</html>')
  const error = t.throws(() => toUTF8(buffer, 'text/html; charset=iso-2022-kr'))
  t.true(error.message.includes('iso-2022-kr'))
})

test('falls back when inferred encoding is unknown to iconv', t => {
  const html = '<html><body>~{VPND~} ~{<:Ky2;S{#,NpJ)l6HK!#~}</body></html>'
  const buffer = Buffer.from(html)
  t.is(jschardet.detect(buffer).encoding, 'HZ-GB-2312')
  t.is(toUTF8(buffer, 'text/html'), html)
})

const ISO_2022_JP = Buffer.concat([
  Buffer.from('<html><body>'),
  Buffer.from([0x1b, 0x24, 0x42, 0x46, 0x7c, 0x4b, 0x5c, 0x38, 0x6c, 0x1b, 0x28, 0x42]),
  Buffer.from('</body></html>')
])

for (const contentType of ['text/html; charset=iso-2022-jp', 'text/html']) {
  test(`ISO-2022-JP from '${contentType}'`, t => {
    t.is(toUTF8(ISO_2022_JP, contentType), '<html><body>日本語</body></html>')
  })
}

const UTF16_HTML = '<html><body>日本語</body></html>'
const utf16le = html => Buffer.from(html, 'utf16le')
const utf16be = html => utf16le(html).swap16()

const UTF16_CASES = [
  ['big-endian with BOM', utf16be('\uFEFF' + UTF16_HTML), 'text/html'],
  ['big-endian with BOM', utf16be('\uFEFF' + UTF16_HTML), 'text/html; charset=utf-16'],
  ['big-endian without BOM', utf16be(UTF16_HTML), 'text/html; charset=UTF-16'],
  ['little-endian with BOM', utf16le('\uFEFF' + UTF16_HTML), 'text/html'],
  ['little-endian with BOM', utf16le('\uFEFF' + UTF16_HTML), 'text/html; charset=utf-16'],
  ['little-endian without BOM', utf16le(UTF16_HTML), 'text/html; charset=utf-16']
]

for (const [name, buffer, contentType] of UTF16_CASES) {
  test(`UTF-16 ${name} from '${contentType}'`, t => {
    t.is(toUTF8(buffer, contentType), UTF16_HTML)
  })
}

test('UTF-16 content shorter than one code unit', t => {
  t.is(toUTF8(Buffer.alloc(0), 'text/html; charset=utf-16'), '')
  t.notThrows(() => toUTF8(Buffer.from([0xfe]), 'text/html; charset=utf-16'))
})

test('falls back when jschardet guesses an unsupported encoding', t => {
  const iconv = require('iconv-lite')
  const buffer = iconv.encode('<html><body>' + 'あ'.repeat(200) + '</body></html>', 'EUC-JP')
  const output = toUTF8(buffer, 'text/html')
  t.true(output.includes('<html>'))
})
