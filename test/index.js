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

const UTF16 = 'text/html; charset=utf-16'
const IDEOGRAPHIC_SPACES = '\u3000'.repeat(200)

test('UTF-16 big-endian without BOM after whitespace', t => {
  const html = '\r\n ' + UTF16_HTML
  t.is(toUTF8(utf16be(html), UTF16), html)
})

test('UTF-16 big-endian BOM wins over content without ASCII', t => {
  t.is(toUTF8(utf16be('\uFEFF日本語'), UTF16), '日本語')
})

test('UTF-16 little-endian BOM wins over content that looks big-endian', t => {
  const text = '一一一'
  t.is(toUTF8(utf16le('\uFEFF' + text), UTF16), text)
})

test('UTF-16 without BOM nor ASCII is little-endian', t => {
  t.is(toUTF8(utf16le('日本語'), UTF16), '日本語')
})

test('UTF-16 byte order is guessed from the start of the content', t => {
  const text = '<p>' + 'a'.repeat(100) + IDEOGRAPHIC_SPACES
  t.is(toUTF8(utf16be(text), UTF16), text)
})

test('UTF-16 weighs little-endian ASCII against big-endian lookalikes', t => {
  t.is(toUTF8(utf16le('一ab'), UTF16), '一ab')
})

test('UTF-16 byte order ignores an odd trailing byte', t => {
  const buffer = Buffer.concat([utf16le('日本語'), Buffer.from([0])])
  t.is(toUTF8(buffer, UTF16), '日本語\uFFFD')
})

for (const targetEncoding of ['utf16', 'utf_16', 'UTF 16', 'utf-16:2000']) {
  test(`UTF-16 big-endian with '${targetEncoding}' as target encoding`, t => {
    const toTarget = require('..')(targetEncoding)
    const buffer = utf16be('<p>')
    t.is(jschardet.detect(buffer).encoding, null)
    t.is(toTarget(buffer), '<p>')
  })
}

test('UTF-16LE declared is never read as big-endian', t => {
  const buffer = utf16be('<p></p>')
  t.is(toUTF8(buffer, 'text/html; charset=utf-16le'), buffer.toString('utf16le'))
})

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
