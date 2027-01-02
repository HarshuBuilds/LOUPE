import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CSV_COLUMNS,
  buildPinboardCsv,
  csvEscape,
  neutralizeFormula,
} from '../src/lib/reportCsv.ts'
import type { PinCard } from '../src/lib/types.ts'

function makePin(overrides: Partial<PinCard> = {}): PinCard {
  return {
    id: 'pin-1',
    kind: 'report',
    lensType: 'ela',
    title: 'SPLICE, "FOUND"',
    subtitle: '03-forensic-edit.jpg · Δ 6.4% · 22× · Q75',
    note: '=cmd|calc\nline2',
    createdAt: 1700000000000,
    png: 'data:image/png;base64,AAAA',
    css: ':root {\n  --report-gain: 22;\n}',
    json: {
      kind: 'loupe.report',
      specimen: { name: '03-forensic-edit.jpg' },
      verdict: { matched: true, label: 'SPLICE SIGNATURE DETECTED' },
    },
    ...overrides,
  }
}

test('csvEscape leaves plain fields untouched and quotes separators', () => {
  assert.equal(csvEscape('plain'), 'plain')
  assert.equal(csvEscape(''), '')
  assert.equal(csvEscape(null), '')
  assert.equal(csvEscape(undefined), '')
  assert.equal(csvEscape('a,b'), '"a,b"')
  assert.equal(csvEscape('say "hi"'), '"say ""hi"""')
  assert.equal(csvEscape('line1\nline2'), '"line1\nline2"')
  assert.equal(csvEscape('cr\r\nlf'), '"cr\r\nlf"')
})

test('csvEscape neutralises spreadsheet formula prefixes', () => {
  assert.equal(csvEscape('=SUM(A1:A2)'), "'=SUM(A1:A2)")
  assert.equal(csvEscape('+1+1'), "'+1+1")
  assert.equal(csvEscape('-1+1'), "'-1+1")
  assert.equal(csvEscape('@SUM(A1)'), "'@SUM(A1)")
  assert.equal(csvEscape('\ttab'), "'\ttab")
  assert.equal(csvEscape('\rcr'), "\"'\rcr\"")
  assert.equal(csvEscape('=1,2'), `"'=1,2"`)
  assert.equal(csvEscape('=say "hi"'), `"'=say ""hi"""`)
  assert.equal(neutralizeFormula('safe'), 'safe')
})

test('buildPinboardCsv writes an RFC-4180 header, rows, and CRLF endings', () => {
  const csv = buildPinboardCsv([makePin()])
  assert.equal(csv.slice(0, -2), [
    CSV_COLUMNS.join(','),
    'pin-1,report,ela,"SPLICE, ""FOUND""",03-forensic-edit.jpg · Δ 6.4% · 22× · Q75,03-forensic-edit.jpg,SPLICE SIGNATURE DETECTED,2023-11-14T22:13:20.000Z,"\'=cmd|calc\nline2"',
  ].join('\r\n'))
  assert.ok(csv.endsWith('\r\n'))
  assert.equal(csv.includes('\r\n"'), false)
})

test('csvEscape handles combined quotes, separators, formulas, and primitives', () => {
  assert.equal(csvEscape('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`)
  assert.equal(csvEscape('-cmd|"/c calc"!A1'), `"'-cmd|""/c calc""!A1"`)
  assert.equal(csvEscape('@SUM(A1,A2)'), `"'@SUM(A1,A2)"`)
  assert.equal(csvEscape('line1\r\nline2'), '"line1\r\nline2"')
  assert.equal(csvEscape('say ""now""'), '"say """"now"""""')
  assert.equal(csvEscape(0), '0')
  assert.equal(csvEscape(false), 'false')
  assert.equal(csvEscape('hello 🌍'), 'hello 🌍')
})

test('buildPinboardCsv neutralises formula cells and keeps quoted newlines intact', () => {
  const csv = buildPinboardCsv([
    makePin({
      title: '+SUM(A1:A2)',
      note: '=1+1, "quoted"\nline2',
      json: {
        kind: 'loupe.report',
        specimen: { name: '03-forensic-edit.jpg' },
        verdict: { matched: true, label: '-SPLICE' },
      },
    }),
  ])
  assert.ok(csv.includes(",'+SUM(A1:A2),"))
  assert.ok(csv.includes(`,"'=1+1, ""quoted""\nline2"`))
  assert.ok(csv.includes(",'-SPLICE,"))
  assert.equal(csv.includes(',=1+1'), false)
  assert.equal(CSV_COLUMNS.some((column) => /^[=+\-@]/.test(column)), false)
})

test('buildPinboardCsv appends a fingerprint column only when a card carries one', () => {
  const print = '0123456789abcdef'
  const csv = buildPinboardCsv([
    makePin({ fingerprint: print }),
    makePin({ id: 'pin-2', title: 'NO PRINT', note: undefined }),
  ])
  const rows = csv.slice(0, -2).split('\r\n')
  assert.equal(rows[0], `${CSV_COLUMNS.join(',')},fingerprint`)
  assert.ok(rows[1].endsWith(`,2023-11-14T22:13:20.000Z,"'=cmd|calc\nline2",${print}`))
  assert.ok(rows[2].endsWith(',2023-11-14T22:13:20.000Z,,'))
  assert.equal(buildPinboardCsv([makePin()]).startsWith(`${CSV_COLUMNS.join(',')}\r\n`), true)

  const fromJson = buildPinboardCsv([
    makePin({
      json: {
        kind: 'loupe.report',
        specimen: { name: '03-forensic-edit.jpg', fingerprint: 'FEDCBA9876543210' },
        verdict: { label: 'SPLICE SIGNATURE DETECTED' },
      },
    }),
  ])
  assert.ok(rows.length === 3)
  assert.ok(fromJson.split('\r\n')[0].endsWith(',fingerprint'))
  assert.ok(fromJson.includes(',FEDCBA9876543210\r\n'))

  const invalid = buildPinboardCsv([makePin({ fingerprint: 'bad-hash' })])
  assert.equal(invalid.startsWith(`${CSV_COLUMNS.join(',')}\r\n`), true)
})

test('buildPinboardCsv escapes swatch readings and empty notes', () => {
  const swatch = makePin({
    id: 'pin-swatch',
    kind: 'swatch',
    lensType: 'chroma',
    title: 'SWATCH #FF4F00',
    subtitle: '02-color-study.jpg · 4.50:1 AA',
    note: undefined,
    json: { kind: 'loupe.swatch', specimen: '02-color-study.jpg' },
  })
  const csv = buildPinboardCsv([swatch])
  const row = csv.split('\r\n')[1]
  assert.equal(
    row,
    'pin-swatch,swatch,chroma,SWATCH #FF4F00,02-color-study.jpg · 4.50:1 AA,02-color-study.jpg,,2023-11-14T22:13:20.000Z,',
  )
  assert.equal(buildPinboardCsv([]), `${CSV_COLUMNS.join(',')}\r\n`)
})
