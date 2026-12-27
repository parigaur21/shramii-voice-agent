// The decision rules as one plain function: facts in, decision out. No database and no AI,
// so every choice has a clear reason and is easy to test.
// slotAction: keep = leave the booking, move = change slot, release = free the slot.
const human = (slotAction, reason, extra = {}) => ({ slotAction, status: 'needs_human', needsHuman: true, priority: 1, reason, ...extra });

export function decide(call, d) {
  if (d.urgent) return human('keep', 'Possible fire or electric danger, so a person must act now.', { priority: 3 });
  if (call.outcome === 'do_not_call' || d.doNotCall) return human('keep', 'Asked not to be called again. Calls are blocked, and a person must review the visit without phoning.');
  if (call.outcome === 'no_answer') return human('keep', 'No answer after 2 tries, so the visit is not confirmed and a person should check before the technician leaves.');
  if (call.outcome === 'wrong_key') return human('keep', 'No valid choice after 2 tries, so we do not know what the customer wants.');
  if (d.modelFailed) return human('keep', 'The AI model could not read the reply, so a person should.', { priority: 2 });
  if (call.outcome === 'cancel' || d.cancel) return { slotAction: 'release', status: 'cancelled', needsHuman: false, priority: 0, reason: 'Customer cancelled, so the slot is free for the waiting list.' };
  if (d.otherDay) return human('release', 'Wants a different day. Only tomorrow can be booked here, so the slot is freed and a person will rebook.');
  if (d.notHome && !d.slot) return human('release', 'Will not be home, even after pressing 1, so the slot is freed and a person will rebook.');

  const wantsMove = call.outcome === 'reschedule' || d.notHome;
  if (d.slot && d.slot !== d.currentSlot) {
    const question = unanswered(d);
    return { slotAction: 'move', slot: d.slot, status: question ? 'needs_human' : 'rescheduled', needsHuman: Boolean(question), priority: question ? 1 : 0, reason: `Asked for ${d.slot} and a technician is free.${question}` };
  }
  if (d.slotFull) return human('keep', `Asked for ${d.slotFull}, which is full, and chose no other slot. The old slot is held.`);
  if (d.slotUnclear) return human('keep', 'The preferred time is not clear, so the old slot is held until a person checks.');
  if (wantsMove && !d.slot) return human('keep', 'Wants to reschedule but gave no time, so the old slot is held.');
  const question = unanswered(d);
  if (question) return { slotAction: 'keep', status: 'confirmed', needsHuman: true, priority: 1, reason: `Visit confirmed.${question}` };
  if (!d.problem || !d.landmark) return { slotAction: 'keep', status: 'confirmed', needsHuman: true, priority: 1, reason: `Visit confirmed, but the ${!d.problem ? 'problem' : 'landmark'} is missing.` };
  return { slotAction: 'keep', status: 'confirmed', needsHuman: false, priority: 0, reason: 'Customer confirmed and gave the details.' };
}

const unanswered = (d) => (d.unanswered.length ? ` A person must answer: "${d.unanswered.join('" and "')}"` : '');
