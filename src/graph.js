// Connects the three agents as one LangGraph graph.
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { config as settings } from './config.js';
import { fillFromWaitingList, getVisit, tomorrow } from './db.js';
import { buildExtractor, shortError } from './extract.js';
import { buildFaq } from './faq.js';
import { SLOT_NAMES } from './slots.js';
import { URGENT_ADVICE } from './safety.js';
import { callingAgent } from './agents/calling.js';
import { afterDetails, detailAgent, emptyDetails, moreToAsk } from './agents/detail.js';
import { decisionAgent } from './agents/decision.js';

const State = Annotation.Root({
  queue: Annotation(),        // visit ids still to call
  fillWaiting: Annotation(),  // fill free slots from the waiting list at the end?
  visit: Annotation(),        // the visit being handled now
  call: Annotation(),         // result of the key press
  details: Annotation(),      // what the detail agent knows so far
  extracted: Annotation(),    // JSON from each reply
  transcript: Annotation(),
  decision: Annotation(),
  results: Annotation({ reducer: (all, one) => all.concat(one), default: () => [] }),
  waitingList: Annotation(),
});

export function buildGraph(db, options = {}) {
  const deps = { db, extractor: options.extractor || buildExtractor(options), faq: buildFaq(options) };

  // Takes the next visit and clears what was left from the last call.
  const nextVisit = async ({ queue }) => {
    if (!queue.length) return { visit: null };
    const visit = await getVisit(db.sql, queue[0]);
    return { queue: queue.slice(1), visit, call: null, details: emptyDetails(visit), extracted: [], transcript: [], decision: null };
  };

  // RAG. If the FAQ has no answer, say so and note the question for a person.
  const faqAgent = async ({ visit, details, transcript }, config) => {
    let result = { answered: false };
    try { result = await deps.faq.invoke(details.question, { ...config, timeout: settings.modelTimeoutMs }); } catch (error) { console.error(`FAQ error: ${shortError(error)}`); }
    const text = result.answered ? result.answer : 'I do not have that information. A person from our team will tell you.';
    config.configurable.customers[visit.id].hear?.({ who: 'agent', text });
    return {
      details: { ...details, question: '', unanswered: result.answered ? details.unanswered : [...details.unanswered, details.question] },
      transcript: [...transcript, { who: 'agent', text, ...(result.answered && { source: `FAQ: ${result.source}` }) }],
    };
  };

  // Tells the customer, and tells the person taking over whether they may phone.
  const humanHandoff = async ({ visit, details, call, decision, transcript }, config) => {
    const mayPhone = !(details.doNotCall || call.outcome === 'do_not_call');
    let text = 'A person from our team will contact you about this.';
    if (details.urgent) text = URGENT_ADVICE[visit.language];
    else if (!mayPhone) text = 'Understood. We will not call you again.';
    else if (decision.status === 'confirmed') text = `You are booked for tomorrow, ${SLOT_NAMES[visit.slot]}. Our team will contact you about the rest.`;
    const onTheLine = call.outcome !== 'no_answer' && call.outcome !== 'do_not_call';
    if (onTheLine) config.configurable.customers[visit.id].hear?.({ who: 'agent', text });
    return {
      decision: { ...decision, handoff: { mayPhone, assignedTo: 'support desk' } },
      transcript: onTheLine ? [...transcript, { who: 'agent', text }] : transcript,
    };
  };

  // MongoDB keeps the whole conversation and the reason for the decision.
  const saveCall = async ({ visit, call, details, extracted, transcript, decision }) => {
    const at = new Date();
    await db.mongo.collection('calls').insertOne({ visitId: visit.id, customer: visit.name, keyResult: call.outcome, transcript, extracted, details, at });
    const log = { visitId: visit.id, customer: visit.name, ...decision, at };
    await db.mongo.collection('decision_logs').insertOne({ ...log });
    return { results: [log] };
  };

  const fillWaitingList = async ({ fillWaiting }) => {
    if (!fillWaiting) return { waitingList: [] };
    const waitingList = await fillFromWaitingList(db.sql, await tomorrow(db.sql));
    if (waitingList.length) {
      await db.mongo.collection('decision_logs').insertMany(waitingList.map((w) => ({ ...w, type: 'waiting_list', needsHuman: false, at: new Date() })));
    }
    return { waitingList };
  };

  return new StateGraph(State)
    .addNode('nextVisit', nextVisit)
    .addNode('callingAgent', callingAgent(deps))
    .addNode('detailAgent', detailAgent(deps))
    .addNode('faqAgent', faqAgent)
    .addNode('decisionAgent', decisionAgent(deps))
    .addNode('humanHandoff', humanHandoff)
    .addNode('saveCall', saveCall)
    .addNode('fillWaitingList', fillWaitingList)
    .addEdge(START, 'nextVisit')
    .addConditionalEdges('nextVisit', (s) => (s.visit ? 'callingAgent' : 'fillWaitingList'), ['callingAgent', 'fillWaitingList'])
    .addConditionalEdges('callingAgent', (s) => (['confirm', 'reschedule'].includes(s.call.outcome) ? 'detailAgent' : 'decisionAgent'), ['detailAgent', 'decisionAgent'])
    .addConditionalEdges('detailAgent', afterDetails, ['detailAgent', 'faqAgent', 'decisionAgent'])
    .addConditionalEdges('faqAgent', (s) => (moreToAsk(s) ? 'detailAgent' : 'decisionAgent'), ['detailAgent', 'decisionAgent'])
    .addConditionalEdges('decisionAgent', (s) => (s.decision.needsHuman ? 'humanHandoff' : 'saveCall'), ['humanHandoff', 'saveCall'])
    .addEdge('humanHandoff', 'saveCall')
    .addEdge('saveCall', 'nextVisit')
    .addEdge('fillWaitingList', END)
    .compile();
}

// Calls every visit in `customers` ({ visitId: customer }), one after another.
export function runCalls(graph, customers, { fillWaiting = true, runName = 'repair-visit-calls', tags = [] } = {}) {
  const queue = Object.keys(customers).map(Number);
  return graph.invoke({ queue, fillWaiting }, { configurable: { customers }, recursionLimit: 25 * queue.length + 10, runName, tags });
}
