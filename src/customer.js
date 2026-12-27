// The customer's side of the call. Swap this file for Twilio or Exotel to make real calls.

// Scripted: `inputs` are the keys pressed and sentences said, in order.
export function scriptedCustomer({ answers = true, inputs = [] }) {
  const left = [...inputs];
  return {
    pickUp: async () => answers,
    reply: async () => left.shift() ?? null, // null = hung up or silent
  };
}

// Interactive: you type the customer's side. An empty line means the customer says nothing.
export function typedCustomer(readline, show) {
  const lines = readline[Symbol.asyncIterator](); // keeps lines typed early, and ends cleanly on Ctrl+D
  const ask = async (label) => {
    process.stdout.write(label);
    const { value, done } = await lines.next();
    return done ? '' : value.trim();
  };
  return {
    hear: show, // prints each agent line as it is spoken
    pickUp: async () => (await ask('Pick up the call? (y/n) ')).toLowerCase() === 'y',
    reply: async () => (await ask('Customer > ')) || null,
  };
}
