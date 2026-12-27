// Agent 2: asks for the problem, landmark and time, and turns each reply into JSON.
// It runs one question at a time. The graph sends it back here until it has what it needs.
import { extractDetails, shortError } from '../extract.js';
import { freeSlots } from '../db.js';
import { isUrgent, isDoNotCall } from '../safety.js';
import { SLOT_NAMES as NAMES } from '../slots.js';

const MAX_QUESTIONS = 4;
const listSlots = (slots) => slots.map((s) => NAMES[s]).join(' or ');

export const emptyDetails = (visit) => ({
  currentSlot: visit.slot, problem: '', landmark: '', slot: '', slotFull: '', slotUnclear: false,
  urgent: false, doNotCall: false, notHome: false, cancel: false, otherDay: false,
  question: '', unanswered: [], modelFailed: false, hungUp: false, asked: 0,
});

const needsSlot = (state) => state.call.outcome === 'reschedule' || state.details.notHome;

function nextQuestion(state, free) {
  const d = state.details;
  const hindi = state.visit.language === 'hi';
  if (d.slotFull) return free.length ? `Sorry, ${NAMES[d.slotFull]} is full. We have ${listSlots(free)}. Which one suits you?` : 'Sorry, every slot tomorrow is full. A person will call you to find another day.';
  if (d.slotUnclear) return 'Which time exactly: 9 to 11, 11 to 1, 2 to 4 or 4 to 6?';
  if (d.notHome && !d.slot) return 'No problem. Would another time tomorrow work, or should I cancel the visit?';
  if (d.asked === 0) return hindi
    ? 'Please tell me the problem, a landmark near you and the time you prefer. / Kripya problem, paas ka landmark aur pasand ka samay batayein.'
    : 'Please tell me the problem with the appliance, a landmark near you and the time you prefer.';
  if (!d.problem) return hindi ? 'What is the problem? / Kya problem hai?' : 'What is the problem with the appliance?';
  if (!d.landmark) return hindi ? 'Is there a landmark nearby? / Paas mein koi landmark hai?' : 'Is there a landmark near your home?';
  return 'What time tomorrow suits you: 9 to 11, 11 to 1, 2 to 4 or 4 to 6?';
}

export const detailAgent = ({ db, extractor }) => async (state, config) => {
  const { visit } = state;
  const customer = config.configurable.customers[visit.id];
  const free = await freeSlots(db.sql, visit.date);
  const asked = nextQuestion(state, free);
  customer.hear?.({ who: 'agent', text: asked });
  const reply = await customer.reply();
  const d = { ...state.details, asked: state.details.asked + 1, question: '' };
  const lines = [{ who: 'agent', text: asked }];

  if (reply === null) {
    lines.push({ who: 'system', text: 'Customer said nothing more' });
    return { details: { ...d, hungUp: true }, transcript: [...state.transcript, ...lines] };
  }
  lines.push({ who: 'customer', text: reply });

  // Safety first, before the model, so it still works when the model is down.
  d.urgent ||= isUrgent(reply);
  d.doNotCall ||= isDoNotCall(reply);

  let found;
  try {
    found = await extractDetails(extractor, { reply, asked, appliance: visit.appliance }, config);
  } catch (error) {
    console.error(`Model error on visit ${visit.id}: ${shortError(error)}`);
    return { details: { ...d, modelFailed: true, problem: d.problem || (d.urgent ? reply : '') }, transcript: [...state.transcript, ...lines] };
  }

  d.problem ||= found.problem;
  d.landmark ||= found.landmark;
  d.question = found.question;
  d.urgent ||= found.urgent;
  d.doNotCall ||= found.intent === 'do_not_call';
  d.notHome ||= found.intent === 'not_home';
  d.cancel ||= found.intent === 'cancel';
  d.otherDay ||= found.otherDay;
  if (found.slot !== 'none') {
    const available = found.slot === visit.slot || free.includes(found.slot);
    d.slot = available ? found.slot : '';
    d.slotFull = available ? '' : found.slot;
    d.slotUnclear = false;
  } else if (found.slotUnclear) {
    d.slotUnclear = true;
  }
  return { details: d, extracted: [...state.extracted, found], transcript: [...state.transcript, ...lines] };
};

// Where to go after each reply.
export function afterDetails(state) {
  const d = state.details;
  if (d.urgent || d.doNotCall || d.cancel || d.otherDay || d.modelFailed) return 'decisionAgent';
  if (d.question) return 'faqAgent';
  return moreToAsk(state) ? 'detailAgent' : 'decisionAgent';
}

export function moreToAsk(state) {
  const d = state.details;
  if (d.hungUp || d.asked >= MAX_QUESTIONS) return false;
  return !d.problem || !d.landmark || d.slotFull || d.slotUnclear || (needsSlot(state) && !d.slot);
}
