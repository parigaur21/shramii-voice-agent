// All PostgreSQL and MongoDB access.
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { MongoClient } from 'mongodb';
import { SLOTS } from './slots.js';

const file = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const UNIQUE_VIOLATION = '23505';

// `schema` lets the tests use their own tables, away from the demo data.
export async function connect({ databaseUrl, mongoUrl, mongoDb }, schema = 'public') {
  const sql = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}`, connectionTimeoutMillis: 5000 });
  const client = new MongoClient(mongoUrl, { serverSelectionTimeoutMS: 5000 });
  return {
    sql,
    mongo: client.db(mongoDb),
    schema,
    close: async () => { await sql.end(); await client.close(); },
  };
}

export async function resetData({ sql, mongo, schema }) {
  const mock = JSON.parse(await file('data/mock.json'));
  await sql.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  await sql.query(await file('db/schema.sql'));
  for (const c of mock.customers) await sql.query('INSERT INTO customers (id, name, phone, language) VALUES ($1,$2,$3,$4)', c);
  for (const t of mock.technicians) await sql.query('INSERT INTO technicians VALUES ($1,$2)', t);
  const date = await tomorrow(sql);
  for (const v of mock.visits) {
    await sql.query('INSERT INTO visits (id, customer_id, appliance) VALUES ($1,$2,$3)', [v.id, v.customer, v.appliance]);
    await sql.query('INSERT INTO schedule VALUES ($1,$2,$3,$4)', [v.id, v.technician, date, v.slot]);
  }
  await sql.query("SELECT setval(pg_get_serial_sequence('visits','id'), (SELECT max(id) FROM visits))");
  for (const w of mock.waitingList) {
    await sql.query('INSERT INTO waiting_list VALUES ($1,$2,$3,$4,$5)', [w.position, w.customer, w.appliance, w.problem, w.slot]);
  }
  await mongo.collection('calls').deleteMany({});
  await mongo.collection('decision_logs').deleteMany({});
}

// As text, so JavaScript time zones cannot shift the day.
export async function tomorrow(sql) {
  const { rows } = await sql.query("SELECT ((now() AT TIME ZONE 'Asia/Kolkata')::date + 1)::text AS day");
  return rows[0].day;
}

export async function getVisit(sql, id) {
  const { rows } = await sql.query(
    `SELECT v.id, v.appliance, v.status, c.id AS "customerId", c.name, c.language, s.slot, s.visit_date::text AS date
     FROM visits v JOIN customers c ON c.id = v.customer_id LEFT JOIN schedule s ON s.visit_id = v.id
     WHERE v.id = $1`, [id]);
  if (!rows[0]) throw new Error(`Visit ${id} not found`);
  return rows[0];
}

export const saveResponse = (sql, visitId, attempt, input, outcome) => sql.query(
  'INSERT INTO call_responses (visit_id, attempt, input, outcome) VALUES ($1,$2,$3,$4)', [visitId, attempt, input, outcome]);

export const updateVisit = (sql, id, status, { problem, landmark } = {}) => sql.query(
  'UPDATE visits SET status=$2, problem=COALESCE($3, problem), landmark=COALESCE($4, landmark) WHERE id=$1',
  [id, status, problem || null, landmark || null]);

export const setDoNotCall = (sql, customerId) => sql.query('UPDATE customers SET do_not_call=true WHERE id=$1', [customerId]);
export const releaseSlot = (sql, visitId) => sql.query('DELETE FROM schedule WHERE visit_id=$1', [visitId]);

// Slots tomorrow where at least one technician is free.
export async function freeSlots(sql, date) {
  const { rows } = await sql.query(
    `SELECT s.slot FROM unnest($2::text[]) AS s(slot) CROSS JOIN technicians t
     WHERE NOT EXISTS (SELECT 1 FROM schedule x WHERE x.technician_id=t.id AND x.visit_date=$1 AND x.slot=s.slot)
     GROUP BY s.slot ORDER BY s.slot`, [date, SLOTS]);
  return rows.map((r) => r.slot);
}

// Puts a visit in a slot with any free technician. Returns false if the slot is full.
// Two calls can pick the same technician at the same moment. The UNIQUE rule rejects the
// second one, and we look again for another free technician.
export async function bookSlot(sql, visitId, date, slot) {
  for (let tries = 0; tries < 5; tries++) {
    try {
      const { rowCount } = await sql.query(
        `INSERT INTO schedule (visit_id, technician_id, visit_date, slot)
         SELECT $1::int, t.id, $2::date, $3::text FROM technicians t
         WHERE NOT EXISTS (SELECT 1 FROM schedule x WHERE x.technician_id=t.id AND x.visit_date=$2::date AND x.slot=$3::text)
         ORDER BY t.id LIMIT 1
         ON CONFLICT (visit_id) DO UPDATE SET technician_id=EXCLUDED.technician_id, slot=EXCLUDED.slot`,
        [visitId, date, slot]);
      return rowCount === 1;
    } catch (error) {
      if (error.code !== UNIQUE_VIOLATION) throw error;
    }
  }
  return false;
}

// Gives free slots to waiting customers, first in line first. Skips anyone who asked not to be called.
// Someone happy with any time gets a slot nobody else is waiting for, if there is one.
export async function fillFromWaitingList(sql, date) {
  const { rows: waiting } = await sql.query(
    `SELECT w.*, c.name FROM waiting_list w JOIN customers c ON c.id = w.customer_id
     WHERE w.status='waiting' AND NOT c.do_not_call ORDER BY w.position`);
  const added = [];
  for (const w of waiting) {
    const free = await freeSlots(sql, date);
    const slot = w.preferred_slot ? free.find((s) => s === w.preferred_slot)
      : free.find((s) => !waiting.some((other) => other.preferred_slot === s)) || free[0];
    if (!slot) {
      added.push({ customer: w.name, slot: null, reason: `Stays on the waiting list: ${w.preferred_slot ? `${w.preferred_slot} is full` : 'no free slot'}.` });
      continue;
    }
    const { rows } = await sql.query(
      `INSERT INTO visits (customer_id, appliance, problem, status) VALUES ($1,$2,$3,'from_waiting_list') RETURNING id`,
      [w.customer_id, w.appliance, w.problem]);
    if (!(await bookSlot(sql, rows[0].id, date, slot))) {
      await sql.query('DELETE FROM visits WHERE id=$1', [rows[0].id]);
      added.push({ customer: w.name, slot: null, reason: `Stays on the waiting list: ${slot} was taken just now.` });
      continue;
    }
    await sql.query("UPDATE waiting_list SET status='scheduled' WHERE position=$1", [w.position]);
    added.push({ visitId: rows[0].id, customer: w.name, slot, reason: `Number ${w.position} on the waiting list and ${slot} was free${w.preferred_slot ? ', which they asked for' : ''}.` });
  }
  return added;
}

export const scheduleByTechnician = async (sql) => (await sql.query(await file('db/schedule_by_technician.sql'))).rows;
export const humanCases = (mongo) => mongo.collection('decision_logs')
  .find({ needsHuman: true }, { projection: { _id: 0 } }).sort({ priority: -1, visitId: 1 }).toArray();
