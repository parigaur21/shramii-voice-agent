// Runs the real graph against PostgreSQL and MongoDB, in a separate test schema and database.
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { config } from '../src/config.js';
import { bookSlot, connect, humanCases, resetData, scheduleByTechnician, tomorrow } from '../src/db.js';
import { buildGraph, runCalls } from '../src/graph.js';
import { scriptedCustomer } from '../src/customer.js';

process.env.LANGSMITH_TRACING = 'false';
const readJson = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
let db, graph;
before(async () => { db = await connect({ ...config, mongoDb: 'shramii_voice_agent_test' }, 'agent_test'); graph = buildGraph(db, { online: false }); });
beforeEach(() => resetData(db));
after(async () => { await db.mongo.dropDatabase(); await db.sql.query('DROP SCHEMA agent_test CASCADE'); await db.close(); });

const call = async (visit, script) => (await runCalls(graph, { [visit]: scriptedCustomer(script) }, { fillWaiting: false }));

for (const c of readJson('cases.json')) {
  test(`case ${c.case}: ${c.title}`, async () => {
    const [got] = (await call(c.visit, c)).results;
    for (const [key, value] of Object.entries(c.expect)) assert.equal(got[key], value, key);
  });
}

test('every response is saved, including no answer and a wrong key', async () => {
  await call(1, { inputs: ['7', '9'] });
  await call(2, { answers: false });
  const { rows } = await db.sql.query('SELECT visit_id, input, outcome FROM call_responses ORDER BY id');
  assert.deepEqual(rows.map((r) => `${r.visit_id}:${r.input}:${r.outcome}`), ['1:7:wrong_key', '1:9:wrong_key', '2:null:no_answer', '2:null:no_answer']);
});

test('"do not call" is saved for the customer and the helper may not phone', async () => {
  await call(8, { inputs: ['1', 'Do not call me again'] });
  assert.equal((await db.sql.query('SELECT do_not_call FROM customers WHERE id=8')).rows[0].do_not_call, true);
  assert.equal((await humanCases(db.mongo))[0].handoff.mayPhone, false);
});

test('PostgreSQL refuses to book the same technician slot twice', async () => {
  const date = await tomorrow(db.sql);
  await assert.rejects(db.sql.query('UPDATE schedule SET technician_id=1, slot=$1 WHERE visit_id=2 AND visit_date=$2', ['09-11', date]), { code: '23505' });
});

test('six customers rushing for two free places: exactly two get them', async () => {
  const date = await tomorrow(db.sql);
  const booked = await Promise.all([1, 2, 3, 4, 5, 6].map((id) => bookSlot(db.sql, id, date, '16-18')));
  assert.equal(booked.filter(Boolean).length, 2);
  assert.equal((await db.sql.query("SELECT 1 FROM schedule WHERE slot='16-18'")).rowCount, 3);
});

test('a model failure goes to a person and does not stop the run', async () => {
  const broken = buildGraph(db, { online: false, extractor: { invoke: async () => { throw new Error('model down'); } } });
  const { results } = await runCalls(broken, { 1: scriptedCustomer({ inputs: ['1', 'leaking'] }), 2: scriptedCustomer({ inputs: ['2'] }) }, { fillWaiting: false });
  assert.deepEqual(results.map((r) => r.status), ['needs_human', 'cancelled']);
});

test('danger still reaches a person at top priority when the model is down', async () => {
  const broken = buildGraph(db, { online: false, extractor: { invoke: async () => { throw new Error('model down'); } } });
  const { results } = await runCalls(broken, { 6: scriptedCustomer({ inputs: ['1', 'There is a burning smell'] }) }, { fillWaiting: false });
  assert.equal(results[0].priority, 3);
});

test('full day: freed slots go to the waiting list and nothing is double booked', async () => {
  const customers = Object.fromEntries(Object.entries(readJson('day.json')).map(([id, s]) => [id, scriptedCustomer(s)]));
  const { results, waitingList } = await runCalls(graph, customers);
  assert.equal(results.length, 10);
  assert.ok(results.every((r) => r.reason));
  assert.deepEqual(waitingList.map((w) => w.slot), ['09-11', '11-13', '16-18', '09-11']);
  const schedule = await scheduleByTechnician(db.sql);
  assert.equal(new Set(schedule.map((s) => s.technician + s.slot)).size, schedule.length);
  assert.ok(!schedule.some((s) => s.status === 'cancelled'));
  assert.equal(await db.mongo.collection('calls').countDocuments(), 10);
});
