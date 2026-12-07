/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strings } from './strings.ts';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test('every string has English and Bangla text with the same placeholders', () => {
  for (const [key, v] of Object.entries(strings)) {
    assert.ok(v.en.trim(), `${key}: English missing`);
    assert.ok(v.bn.trim(), `${key}: Bangla missing`);
    assert.deepEqual(placeholders(v.en), placeholders(v.bn), `${key}: placeholders differ`);
    assert.doesNotMatch(v.en, /[অ-ঔক-হ]/, `${key}: Bangla letters in the English text`);
  }
});
