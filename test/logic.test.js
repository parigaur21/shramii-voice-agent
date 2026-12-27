// Fast tests: no database and no AI model.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DetailsSchema, extractWithRules } from '../src/extract.js';
import { isUrgent, isDoNotCall } from '../src/safety.js';
import { buildFaq } from '../src/faq.js';
import { decide } from '../src/decide.js';
import { emptyDetails } from '../src/agents/detail.js';

const details = (more) => ({ ...emptyDetails({ slot: '09-11' }), ...more });
const full = { problem: 'leak', landmark: 'near park' };

test('the 10 JSONL samples match the schema, and the offline rules agree on the key fields', () => {
  const rows = readFileSync(new URL('../data/training.jsonl', import.meta.url), 'utf8').trim().split(/\r?\n/).map(JSON.parse);
  assert.equal(rows.length, 10);
  for (const { input, output } of rows) {
    DetailsSchema.strict().parse(output);
    const got = extractWithRules(input);
    for (const key of ['intent', 'slot', 'slotUnclear', 'otherDay', 'urgent', 'language']) assert.equal(got[key], output[key], `${key}: ${input}`);
    assert.equal(Boolean(got.problem), Boolean(output.problem), `problem: ${input}`);
    assert.equal(Boolean(got.landmark), Boolean(output.landmark), `landmark: ${input}`);
  }
});

test('danger and do-not-call words are found in English and Hindi, without false alarms', () => {
  for (const t of ['There is a burning smell', 'jalne ki badbu aa rahi hai', 'जलने की बदबू आ रही है', 'dhuan nikal raha hai', 'It gave me an electric shock']) assert.ok(isUrgent(t), t);
  for (const t of ['Oven is not heating', 'near Agra bakery', 'Come at 4 pm', 'Fridge is not cooling', 'pani jaldi aata hai']) assert.ok(!isUrgent(t), t);
  for (const t of ['Do not call me again', "don't call me", 'Stop calling me', 'Mujhe dobara call mat karna', 'मुझे कॉल मत करना']) assert.ok(isDoNotCall(t), t);
  for (const t of ['Call me when you arrive', 'Please call before coming']) assert.ok(!isDoNotCall(t), t);
});

test('the FAQ answers what it knows and refuses what it does not', async () => {
  const faq = buildFaq({ online: false });
  assert.match((await faq.invoke('What is the visit charge?')).answer, /299/);
  assert.match((await faq.invoke('Is there a service warranty on repairs?')).answer, /30 day/);
  for (const q of ['How much will the repair cost?', 'Repair ka kitna kharcha aayega?', 'Do you sell new televisions?']) assert.equal((await faq.invoke(q)).answered, false, q);
});

test('danger comes before everything, even a cancellation', () => {
  assert.equal(decide({ outcome: 'cancel' }, details({ urgent: true })).priority, 3);
});

test('decisions', () => {
  const pick = (outcome, d) => { const r = decide({ outcome }, details(d)); return [r.slotAction, r.status, r.needsHuman]; };
  assert.deepEqual(pick('confirm', full), ['keep', 'confirmed', false]);
  assert.deepEqual(pick('cancel', {}), ['release', 'cancelled', false]);
  assert.deepEqual(pick('confirm', { problem: 'leak' }), ['keep', 'confirmed', true]);
  assert.deepEqual(pick('reschedule', { ...full, slot: '16-18' }), ['move', 'rescheduled', false]);
  assert.deepEqual(pick('reschedule', { ...full }), ['keep', 'needs_human', true]);
  assert.deepEqual(pick('reschedule', { otherDay: true }), ['release', 'needs_human', true]);
  assert.deepEqual(pick('confirm', { notHome: true, slot: '16-18', ...full }), ['move', 'rescheduled', false]);
  assert.deepEqual(pick('wrong_key', {}), ['keep', 'needs_human', true]);
  assert.deepEqual(pick('confirm', { modelFailed: true }), ['keep', 'needs_human', true]);
});
