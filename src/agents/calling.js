// Agent 1: calls the customer and reads the key they press.
import { saveResponse } from '../db.js';
import { SLOT_NAMES } from '../slots.js';
import { isUrgent, isDoNotCall } from '../safety.js';

const MAX_TRIES = 2;
const MENU = 'Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.';
const MENU_HI = 'Kal ki visit confirm karne ke liye 1, cancel karne ke liye 2, samay badalne ke liye 3 dabayein.';
const CHOICES = { 1: 'confirm', 2: 'cancel', 3: 'reschedule' };
const REPLIES = {
  confirm: 'Thank you, your visit is confirmed. I need a few details for the technician.',
  cancel: 'Your visit is cancelled. There is no charge. Thank you for telling us.',
  reschedule: 'Sure, let us find another time tomorrow.',
  wrong_key: 'Sorry, that is not a valid choice.',
  do_not_call: 'Understood. We will not call you again. Goodbye.',
};

export const callingAgent = ({ db }) => async (state, config) => {
  const { visit } = state;
  const customer = config.configurable.customers[visit.id];
  const lines = [];
  const say = (text) => { lines.push({ who: 'agent', text }); customer.hear?.({ who: 'agent', text }); };
  const finish = (outcome) => ({ call: { outcome }, transcript: [...state.transcript, ...lines] });

  // Call, and try once more if nobody answers.
  let answered = false;
  for (let attempt = 1; attempt <= MAX_TRIES && !answered; attempt++) {
    answered = await customer.pickUp();
    if (!answered) {
      lines.push({ who: 'system', text: `No answer (try ${attempt} of ${MAX_TRIES})` });
      await saveResponse(db.sql, visit.id, attempt, null, 'no_answer');
    }
  }
  if (!answered) return finish('no_answer');

  say(`Hello ${visit.name}, this is the repair service about your ${visit.appliance} visit tomorrow, ${SLOT_NAMES[visit.slot]}.`);
  for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
    say(visit.language === 'hi' ? `${MENU} / ${MENU_HI}` : MENU);
    const input = await customer.reply();
    lines.push(input === null ? { who: 'system', text: 'Customer said nothing' } : { who: 'customer', text: input });

    let outcome = CHOICES[input?.trim()] || 'wrong_key';
    if (input && isUrgent(input)) outcome = 'urgent';
    else if (input && isDoNotCall(input)) outcome = 'do_not_call';

    await saveResponse(db.sql, visit.id, attempt, input, outcome);
    if (REPLIES[outcome]) say(REPLIES[outcome]);
    if (outcome === 'urgent') return { ...finish('urgent'), details: { ...state.details, urgent: true, problem: input } };
    if (outcome !== 'wrong_key') return finish(outcome);
  }
  return finish('wrong_key');
};
