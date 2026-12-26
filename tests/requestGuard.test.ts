import { test } from 'node:test'
import assert from 'node:assert/strict'
import { StaleResultError, createRequestGuard, isStaleResult, tokenFor } from '../src/lib/requestGuard.ts'

test('request guard marks only the newest token as current', () => {
  const guard = createRequestGuard()
  const first = guard.begin()
  assert.equal(guard.isCurrent(first), true)
  const second = guard.begin()
  assert.equal(guard.isCurrent(first), false)
  assert.equal(guard.isCurrent(second), true)
})

test('request tokens report staleness when superseded', () => {
  const guard = createRequestGuard()
  const first = guard.begin()
  const token = tokenFor(guard, first)
  assert.equal(token.isStale(), false)
  guard.begin()
  assert.equal(token.isStale(), true)
})

test('stale result errors are identified cleanly', () => {
  assert.equal(isStaleResult(new StaleResultError()), true)
  assert.equal(isStaleResult(new Error('other')), false)
  assert.equal(isStaleResult(null), false)
  assert.equal(new StaleResultError().name, 'StaleResultError')
})
