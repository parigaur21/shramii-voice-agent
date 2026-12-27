-- Rebuilt on every demo run. Mock data only.
DROP TABLE IF EXISTS call_responses, schedule, waiting_list, visits, technicians, customers;

CREATE TABLE customers (
  id          INT PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT NOT NULL,
  language    TEXT NOT NULL CHECK (language IN ('en', 'hi')),
  do_not_call BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE technicians (
  id   INT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE visits (
  id          SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id),
  appliance   TEXT NOT NULL,
  problem     TEXT,
  landmark    TEXT,
  status      TEXT NOT NULL DEFAULT 'booked' CHECK (status IN
    ('booked', 'confirmed', 'rescheduled', 'cancelled', 'needs_human', 'from_waiting_list'))
);

CREATE TABLE schedule (
  visit_id      INT PRIMARY KEY REFERENCES visits(id),
  technician_id INT NOT NULL REFERENCES technicians(id),
  visit_date    DATE NOT NULL,
  slot          TEXT NOT NULL CHECK (slot IN ('09-11', '11-13', '14-16', '16-18')),
  -- The rule that stops double booking, whatever the code does:
  UNIQUE (technician_id, visit_date, slot)
);

CREATE TABLE waiting_list (
  position       INT PRIMARY KEY,
  customer_id    INT NOT NULL REFERENCES customers(id),
  appliance      TEXT NOT NULL,
  problem        TEXT NOT NULL,
  preferred_slot TEXT,                 -- NULL means any slot
  status         TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'scheduled'))
);

CREATE TABLE call_responses (
  id         SERIAL PRIMARY KEY,
  visit_id   INT NOT NULL REFERENCES visits(id),
  attempt    INT NOT NULL,
  input      TEXT,                     -- what was pressed or said; NULL if no answer
  outcome    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
