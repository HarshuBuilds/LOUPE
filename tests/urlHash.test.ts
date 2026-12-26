import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseUrlHash, serializeUrlHash } from '../src/lib/urlHash.ts'
import type { ThemeName } from '../src/lib/types.ts'

test('parseUrlHash reads specimen and theme from a hash', () => {
  assert.deepEqual(parseUrlHash('#specimen=03-forensic-edit.jpg&theme=daylight'), {
    specimenId: '03-forensic-edit.jpg',
    theme: 'daylight',
  })
  assert.deepEqual(parseUrlHash('specimen=upload-42&theme=darkroom'), {
    specimenId: 'upload-42',
    theme: 'darkroom',
  })
})

test('parseUrlHash drops unknown themes and empty specimen ids', () => {
  assert.deepEqual(parseUrlHash('#theme=noir&specimen='), { specimenId: null, theme: null })
  assert.deepEqual(parseUrlHash(''), { specimenId: null, theme: null })
  assert.deepEqual(parseUrlHash('#'), { specimenId: null, theme: null })
  assert.deepEqual(parseUrlHash('#specimen=%20%20&theme=daylight'), {
    specimenId: null,
    theme: 'daylight',
  })
})

test('parseUrlHash validates specimen ids when a slide list is given', () => {
  const valid = ['01-camera-exif.jpg', '03-forensic-edit.jpg']
  assert.deepEqual(parseUrlHash('#specimen=03-forensic-edit.jpg&theme=daylight', valid), {
    specimenId: '03-forensic-edit.jpg',
    theme: 'daylight',
  })
  // Unknown ID falls back to null so the app picks its default slide.
  assert.deepEqual(parseUrlHash('#specimen=missing-slide&theme=darkroom', valid), {
    specimenId: null,
    theme: 'darkroom',
  })
  assert.deepEqual(parseUrlHash('#specimen=03-forensic-edit.jpg', []), {
    specimenId: null,
    theme: null,
  })
})

test('serializeUrlHash writes only present fields and encodes values', () => {
  assert.equal(
    serializeUrlHash({ specimenId: '03-forensic-edit.jpg', theme: 'daylight' }),
    '#specimen=03-forensic-edit.jpg&theme=daylight',
  )
  assert.equal(serializeUrlHash({ theme: 'darkroom' }), '#theme=darkroom')
  assert.equal(serializeUrlHash({ specimenId: 'upload-1' }), '#specimen=upload-1')
  assert.equal(serializeUrlHash({ specimenId: 'a b' }), '#specimen=a+b')
  assert.equal(serializeUrlHash({ specimenId: null, theme: null }), '')
  assert.equal(serializeUrlHash({}), '')
})

test('serializeUrlHash ignores invalid themes and round-trips through parseUrlHash', () => {
  assert.equal(serializeUrlHash({ theme: 'noir' as ThemeName }), '')
  const hash = serializeUrlHash({ specimenId: 'upload-1', theme: 'daylight' })
  assert.deepEqual(parseUrlHash(hash, ['upload-1']), {
    specimenId: 'upload-1',
    theme: 'daylight',
  })
})
