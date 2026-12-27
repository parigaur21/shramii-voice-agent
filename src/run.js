// Command line entry point: day | cases | talk [visitId] | show | fail
import { config, modeName } from './config.js'; // first, so .env is loaded
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { awaitAllCallbacks } from '@langchain/core/callbacks/promises';
import { connect, humanCases, resetData, scheduleByTechnician } from './db.js';
import { buildGraph, runCalls } from './graph.js';
import { scriptedCustomer, typedCustomer } from './customer.js';

const readJson = async (name) => JSON.parse(await readFile(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const print = (transcript) => transcript.forEach((l) => console.log(`  ${l.who.padEnd(8)} ${l.text}${l.source ? `  [${l.source}]` : ''}`));

const commands = {
  // Calls all 10 customers, then builds the schedule.
  async day(db) {
    await resetData(db);
    const scripts = await readJson('day.json');
    const customers = Object.fromEntries(Object.entries(scripts).map(([id, s]) => [id, scriptedCustomer(s)]));
    const result = await runCalls(buildGraph(db), customers, { runName: 'full-day', tags: ['demo'] });
    console.log('\nDECISIONS');
    result.results.forEach((r) => console.log(`  Visit ${r.visitId} ${r.customer}: ${r.status}. ${r.reason}`));
    console.log('\nWAITING LIST');
    result.waitingList.forEach((w) => console.log(`  ${w.customer}: ${w.slot || 'no slot'}. ${w.reason}`));
    await commands.show(db);
  },

  // The 8 test cases from the assignment. Each starts from fresh data.
  async cases(db) {
    const graph = buildGraph(db);
    let failed = 0;
    for (const c of await readJson('cases.json')) {
      await resetData(db);
      const result = await runCalls(graph, { [c.visit]: scriptedCustomer(c) }, { fillWaiting: false, runName: `case-${c.case}`, tags: ['test-case'] });
      const got = result.results[0];
      const ok = Object.entries(c.expect).every(([key, value]) => got[key] === value);
      if (!ok) failed++;
      console.log(`\nCASE ${c.case}: ${c.title}  ${ok ? 'PASS' : `FAIL, expected ${JSON.stringify(c.expect)}`}`);
      print(result.transcript);
      console.log(`  => ${got.status}, slot: ${got.slotAction}, human: ${got.needsHuman ? 'yes' : 'no'}. ${got.reason}`);
    }
    console.log(`\n${8 - failed} of 8 cases passed`);
    if (failed) process.exitCode = 1;
  },

  // You play the customer.
  async talk(db, visitId = '1') {
    await resetData(db);
    const readline = createInterface({ input: process.stdin, output: process.stdout });
    const customer = typedCustomer(readline, (l) => console.log(`${l.who === 'agent' ? 'Agent    > ' : ''}${l.text}`));
    const result = await runCalls(buildGraph(db), { [visitId]: customer }, { fillWaiting: false, runName: 'typed-call', tags: ['demo'] });
    readline.close();
    console.log('\nJSON from your replies:', JSON.stringify(result.extracted, null, 2));
    console.log(`\nDecision: ${result.results[0].status}. ${result.results[0].reason}`);
  },

  // The database evidence the assignment asks for.
  async show(db) {
    console.log('\nPOSTGRESQL: tomorrow by technician (db/schedule_by_technician.sql)');
    console.table(await scheduleByTechnician(db.sql));
    console.log("MONGODB: cases sent to a human, db.decision_logs.find({ needsHuman: true }).sort({ priority: -1 })");
    console.table((await humanCases(db.mongo)).map(({ visitId, customer, priority, reason }) => ({ visitId, customer, priority, reason })));
    console.log('MONGODB: one saved call');
    console.log(JSON.stringify(await db.mongo.collection('calls').findOne({ 'extracted.0': { $exists: true } }), null, 2));
  },

  // A run that really fails, for the failed LangSmith trace: PostgreSQL is unreachable.
  async fail() {
    const db = await connect({ ...config, databaseUrl: 'postgresql://nobody@127.0.0.1:1/none' });
    try {
      await runCalls(buildGraph(db), { 1: scriptedCustomer({ inputs: ['1'] }) }, { runName: 'database-down', tags: ['expected-failure'] });
    } catch (error) {
      console.log(`The run failed as intended: ${error.message || error.code}. Nothing was saved, so the call can be tried again.`);
    } finally { await db.close(); }
  },
};

const [name = 'day', arg] = process.argv.slice(2);
if (!commands[name]) throw new Error(`Unknown command "${name}". Use: ${Object.keys(commands).join(', ')}`);
console.log(`Mode: ${modeName}. LangSmith tracing: ${process.env.LANGSMITH_TRACING === 'true' ? 'on' : 'off'}.`);
if (name === 'fail') await commands.fail();
else {
  const db = await connect(config);
  try { await commands[name](db, arg); }
  catch (error) {
    if (error.code === 'ECONNREFUSED') console.error('Cannot reach PostgreSQL. Start it with "npm run db" in another terminal.');
    else throw error;
    process.exitCode = 1;
  } finally { await db.close(); }
}
await awaitAllCallbacks(); // make sure the traces are sent before we exit
