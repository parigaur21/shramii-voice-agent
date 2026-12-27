// Agent 3: applies the decision to tomorrow's schedule.
import { decide } from '../decide.js';
import { SLOT_NAMES } from '../slots.js';
import { bookSlot, releaseSlot, setDoNotCall, updateVisit } from '../db.js';

export const decisionAgent = ({ db }) => async (state, config) => {
  const { visit, call, details } = state;
  let decision = decide(call, details);

  if (decision.slotAction === 'move' && !(await bookSlot(db.sql, visit.id, visit.date, decision.slot))) {
    // Someone else took the last place between asking and booking.
    decision = { slotAction: 'keep', status: 'needs_human', needsHuman: true, priority: 1, reason: `${decision.slot} was taken just now, so the old slot is held.` };
  }
  if (decision.slotAction === 'release') await releaseSlot(db.sql, visit.id);
  if (call.outcome === 'do_not_call' || details.doNotCall) await setDoNotCall(db.sql, visit.customerId);
  await updateVisit(db.sql, visit.id, decision.status, details);
  // The human handoff has its own closing words, and a cancelled call has already ended.
  if (decision.needsHuman || decision.status === 'cancelled') return { decision };
  const text = `You are booked for tomorrow, ${SLOT_NAMES[decision.slot || visit.slot]}. Thank you, goodbye.`;
  config.configurable.customers[visit.id].hear?.({ who: 'agent', text });
  return { decision, transcript: [...state.transcript, { who: 'agent', text }] };
};
