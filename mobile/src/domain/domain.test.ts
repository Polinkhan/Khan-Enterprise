/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { amountInWords, formatTaka, parseTaka, groupLakh } from './money.ts';
import { toBaseMilli, fromBaseMilli, movingAverage } from './quantity.ts';
import { can, canGiveDiscount } from './permissions.ts';
import { uuidv7, docNumber } from './ids.ts';
import { isValidPin, normalizeBdPhone } from './phone.ts';

test('lakh grouping and taka format', () => {
  assert.equal(groupLakh('1234567'), '12,34,567');
  assert.equal(groupLakh('100000'), '1,00,000');
  assert.equal(groupLakh('999'), '999');
  assert.equal(formatTaka(12345600, 'en'), 'Tk 1,23,456.00');
  assert.equal(formatTaka(12345650, 'bn'), '৳ ১,২৩,৪৫৬.৫০');
  assert.equal(formatTaka(-5000, 'en'), 'Tk -50.00');
});

test('parse taka from Bangla and English input', () => {
  assert.equal(parseTaka('1,250.5'), 125050);
  assert.equal(parseTaka('১২৫০'), 125000);
  assert.equal(parseTaka('abc'), null);
  assert.equal(parseTaka('1.234'), null);
});

test('amount in words', () => {
  assert.equal(amountInWords(125050, 'bn'), 'এক হাজার দুই শত পঞ্চাশ টাকা পঞ্চাশ পয়সা মাত্র');
  assert.equal(amountInWords(150000000, 'en'), 'Taka fifteen lakh only');
  assert.equal(amountInWords(1234567800, 'en'), 'Taka one crore twenty-three lakh forty-five thousand six hundred seventy-eight only');
  assert.equal(amountInWords(0, 'bn'), 'শূন্য টাকা মাত্র');
});

test('unit conversion keeps exact base quantities', () => {
  assert.equal(toBaseMilli(2, 12), 24000); // 2 dozen = 24 pcs
  assert.equal(toBaseMilli(1.5, 1), 1500);
  assert.equal(fromBaseMilli(24000, 12), 2);
});

test('moving average cost', () => {
  assert.equal(movingAverage(10000, 100, 10000, 200), 150);
  assert.equal(movingAverage(0, 100, 5000, 300), 300);
  assert.equal(movingAverage(-2000, 100, 5000, 300), 300);
});

test('permissions deny by default and cap discounts', () => {
  assert.equal(can('owner', 'user.manage'), true);
  assert.equal(can('salesman', 'cost.view'), false);
  assert.equal(can('manager', 'user.manage'), false);
  assert.equal(canGiveDiscount('salesman', 300, 10000), true); // 3%
  assert.equal(canGiveDiscount('salesman', 301, 10000), false);
  assert.equal(canGiveDiscount('owner', 10000, 10000), true);
});

test('uuidv7 format and ordering', () => {
  const rb = (n: number) => new Uint8Array(randomBytes(n));
  const a = uuidv7(rb, 1000);
  const b = uuidv7(rb, 2000);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(a < b);
  assert.equal(docNumber('A', 123), 'A-000123');
});

test('mobile numbers normalise and PINs are 5 digits', () => {
  assert.equal(normalizeBdPhone('+880 1712-345678'), '01712345678');
  assert.equal(normalizeBdPhone('০১৭১২৩৪৫৬৭৮'), '01712345678');
  assert.equal(normalizeBdPhone('01212345678'), null);
  assert.equal(normalizeBdPhone('0171234567'), null);
  assert.equal(isValidPin('12345'), true);
  assert.equal(isValidPin('1234'), false);
  assert.equal(isValidPin('123456'), false);
});
