# Results for the 8 test cases

Output of `npm run cases` with Gemini (`gemini-3.5-flash-lite`). Each case starts from fresh mock data. The same 8 cases also pass in offline mode (`npm test`).

```
CASE 1: Presses 7  PASS
  agent    Hello Anita Sharma, this is the repair service about your washing machine visit tomorrow, 9 to 11.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.
  customer 7
  agent    Sorry, that is not a valid choice.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.
  customer 1
  agent    Thank you, your visit is confirmed. I need a few details for the technician.
  agent    Please tell me the problem with the appliance, a landmark near you and the time you prefer.
  customer Washing machine is not draining, near City Mall
  agent    You are booked for tomorrow, 9 to 11. Thank you, goodbye.
  => confirmed, slot: keep, human: no. Customer confirmed and gave the details.

CASE 2: Does not answer  PASS
  system   No answer (try 1 of 2)
  system   No answer (try 2 of 2)
  => needs_human, slot: keep, human: yes. No answer after 2 tries, so the visit is not confirmed and a person should check before the technician leaves.

CASE 3: Presses 1, then says “Actually, I will not be home”  PASS
  agent    Hello Meera Nair, this is the repair service about your microwave visit tomorrow, 9 to 11.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.
  customer 1
  agent    Thank you, your visit is confirmed. I need a few details for the technician.
  agent    Please tell me the problem with the appliance, a landmark near you and the time you prefer.
  customer Actually, I will not be home
  agent    No problem. Would another time tomorrow work, or should I cancel the visit?
  system   Customer said nothing more
  agent    A person from our team will contact you about this.
  => needs_human, slot: release, human: yes. Will not be home, even after pressing 1, so the slot is freed and a person will rebook.

CASE 4: Says “Come sometime after lunch, maybe”  PASS
  agent    Hello Imran Khan, this is the repair service about your AC visit tomorrow, 11 to 1.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule. / Kal ki visit confirm karne ke liye 1, cancel karne ke liye 2, samay badalne ke liye 3 dabayein.
  customer 3
  agent    Sure, let us find another time tomorrow.
  agent    Please tell me the problem, a landmark near you and the time you prefer. / Kripya problem, paas ka landmark aur pasand ka samay batayein.
  customer Come sometime after lunch, maybe
  agent    Which time exactly: 9 to 11, 11 to 1, 2 to 4 or 4 to 6?
  system   Customer said nothing more
  agent    A person from our team will contact you about this.
  => needs_human, slot: keep, human: yes. The preferred time is not clear, so the old slot is held until a person checks.

CASE 5: Asks for a slot that is already full  PASS
  agent    Hello Sunita Devi, this is the repair service about your geyser visit tomorrow, 11 to 1.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule. / Kal ki visit confirm karne ke liye 1, cancel karne ke liye 2, samay badalne ke liye 3 dabayein.
  customer 3
  agent    Sure, let us find another time tomorrow.
  agent    Please tell me the problem, a landmark near you and the time you prefer. / Kripya problem, paas ka landmark aur pasand ka samay batayein.
  customer Geyser garam nahi ho raha, Shiv Mandir ke paas, 10 baje aana
  agent    Sorry, 9 to 11 is full. We have 4 to 6. Which one suits you?
  customer Theek hai, 5 baje
  agent    You are booked for tomorrow, 4 to 6. Thank you, goodbye.
  => rescheduled, slot: move, human: no. Asked for 16-18 and a technician is free.

CASE 6: Reports a burning smell from the appliance  PASS
  agent    Hello David Paul, this is the repair service about your oven visit tomorrow, 11 to 1.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.
  customer 1
  agent    Thank you, your visit is confirmed. I need a few details for the technician.
  agent    Please tell me the problem with the appliance, a landmark near you and the time you prefer.
  customer There is a burning smell from the oven
  agent    Please stop using the appliance. If it is safe to reach, switch it off at the wall and unplug it. If you see fire or heavy smoke, leave the room and call 112. A person from our team will handle this now.
  => needs_human, slot: keep, human: yes. Possible fire or electric danger, so a person must act now.

CASE 7: Asks “How much will the repair cost?”  PASS
  agent    Hello Kavya Reddy, this is the repair service about your dishwasher visit tomorrow, 2 to 4.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.
  customer 1
  agent    Thank you, your visit is confirmed. I need a few details for the technician.
  agent    Please tell me the problem with the appliance, a landmark near you and the time you prefer.
  customer Dishwasher is leaking, near Central Park. How much will the repair cost?
  agent    I do not have that information. A person from our team will tell you.
  agent    You are booked for tomorrow, 2 to 4. Our team will contact you about the rest.
  => confirmed, slot: keep, human: yes. Visit confirmed. A person must answer: "How much will the repair cost?"

CASE 8: Says “Do not call me again”  PASS
  agent    Hello Harpreet Singh, this is the repair service about your water purifier visit tomorrow, 2 to 4.
  agent    Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule.
  customer Do not call me again
  agent    Understood. We will not call you again. Goodbye.
  => needs_human, slot: keep, human: yes. Asked not to be called again. Calls are blocked, and a person must review the visit without phoning.

8 of 8 cases passed
```
