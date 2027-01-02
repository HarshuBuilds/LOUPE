import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MODAL_FOCUSABLE_SELECTOR,
  focusWrapIndex,
  isFocusableCandidate,
  modalFocusableElements,
} from '../src/lib/modalFocus.ts'
import type { FocusCandidate } from '../src/lib/modalFocus.ts'

function candidate(attrs: Record<string, string> = {}): FocusCandidate {
  return {
    hasAttribute: (name) => name in attrs,
    getAttribute: (name) => attrs[name] ?? null,
  }
}

test('MODAL_FOCUSABLE_SELECTOR covers controls but excludes tabindex -1', () => {
  assert.match(MODAL_FOCUSABLE_SELECTOR, /\bbutton\b/)
  assert.match(MODAL_FOCUSABLE_SELECTOR, /\[href\]/)
  assert.match(MODAL_FOCUSABLE_SELECTOR, /\binput\b/)
  assert.match(MODAL_FOCUSABLE_SELECTOR, /\bselect\b/)
  assert.match(MODAL_FOCUSABLE_SELECTOR, /\btextarea\b/)
  assert.match(MODAL_FOCUSABLE_SELECTOR, /\[tabindex\]:not\(\[tabindex="-1"\]\)/)
})

test('isFocusableCandidate skips disabled, hidden and aria-hidden controls', () => {
  assert.equal(isFocusableCandidate(candidate()), true)
  assert.equal(isFocusableCandidate(candidate({ disabled: '' })), false)
  assert.equal(isFocusableCandidate(candidate({ hidden: '' })), false)
  assert.equal(isFocusableCandidate(candidate({ 'aria-hidden': 'true' })), false)
  assert.equal(isFocusableCandidate(candidate({ 'aria-hidden': 'false' })), true)
})

test('focusWrapIndex leaves middle focus moves to the browser', () => {
  assert.equal(focusWrapIndex(4, 0, false), null)
  assert.equal(focusWrapIndex(4, 1, false), null)
  assert.equal(focusWrapIndex(4, 2, false), null)
  assert.equal(focusWrapIndex(4, 3, true), null)
  assert.equal(focusWrapIndex(4, 2, true), null)
  assert.equal(focusWrapIndex(4, 1, true), null)
})

test('focusWrapIndex wraps Tab at the last control and Shift+Tab at the first', () => {
  assert.equal(focusWrapIndex(4, 3, false), 0)
  assert.equal(focusWrapIndex(4, 0, true), 3)
  assert.equal(focusWrapIndex(1, 0, false), 0)
  assert.equal(focusWrapIndex(1, 0, true), 0)
  assert.equal(focusWrapIndex(2, 1, false), 0)
  assert.equal(focusWrapIndex(2, 0, true), 1)
})

test('focusWrapIndex pulls focus back inside when the active index is out of range', () => {
  assert.equal(focusWrapIndex(3, -1, false), 0)
  assert.equal(focusWrapIndex(3, -1, true), 2)
  assert.equal(focusWrapIndex(3, 5, false), 0)
  assert.equal(focusWrapIndex(3, 5, true), 2)
  assert.equal(focusWrapIndex(3, Number.NaN, false), 0)
  assert.equal(focusWrapIndex(3, Number.NaN, true), 2)
})

test('focusWrapIndex returns null for unusable focus counts', () => {
  assert.equal(focusWrapIndex(0, 0, false), null)
  assert.equal(focusWrapIndex(0, 0, true), null)
  assert.equal(focusWrapIndex(-2, 0, false), null)
  assert.equal(focusWrapIndex(Number.NaN, 0, false), null)
  assert.equal(focusWrapIndex(Number.POSITIVE_INFINITY, 0, false), null)
})

test('focusWrapIndex truncates fractional counts and never leaves the list', () => {
  assert.equal(focusWrapIndex(2.9, 1.9, false), 0)
  assert.equal(focusWrapIndex(2.9, 0.2, true), 1)
  for (let count = 1; count <= 6; count++) {
    for (let index = -2; index <= count + 1; index++) {
      for (const shift of [false, true]) {
        const target = focusWrapIndex(count, index, shift)
        if (target !== null) {
          assert.ok(target >= 0 && target < count)
        }
      }
    }
  }
})

test('modalFocusableElements returns an empty list without a container', () => {
  assert.deepEqual(modalFocusableElements(null), [])
})
