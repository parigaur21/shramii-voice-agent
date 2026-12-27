# Voice AI Agent for repair visits

A small system that calls customers the day before a repair visit, confirms the visit, collects details and builds tomorrow's technician schedule. It is a text simulation with mock data. No real phone calls are made.

Built with LangGraph, LangChain, LangSmith, PostgreSQL and MongoDB, in JavaScript (Node.js).

## How it works

| Agent | Job | File |
|---|---|---|
| Calling agent | Says the menu, reads key 1, 2 or 3, saves every response | `src/agents/calling.js` |
| Detail agent | Asks for the problem, landmark and time. Turns Hindi or English replies into JSON | `src/agents/detail.js` |
| Decision agent | Updates the schedule, or sends the case to a person, with a one-line reason | `src/agents/decision.js` |

`src/graph.js` connects them. See the [flow diagram](docs/flow.md) and the [integration design](docs/integration.md).

## Set up

You need Node.js 20.12 or newer, and MongoDB on `localhost:27017`.

```
npm install
cp .env.example .env
npm run db
```

`npm run db` starts a real PostgreSQL server on port 5433. Its data is kept in `.shramii-voice-agent-postgres` in your home folder. Leave it running and use a second terminal for the rest. If you prefer Docker, use `npm run db:docker`. On Windows, keep the project in a short folder such as `C:\projects`, because very long paths stop PostgreSQL from starting.

Then add your keys to `.env`:

- `GOOGLE_API_KEY` turns on Gemini. Without it the project runs in **offline mode**, where simple rules replace the model.
- `LANGSMITH_API_KEY` and `LANGSMITH_TRACING=true` send traces to LangSmith.

## Run

| Command | What it does |
|---|---|
| `npm run cases` | Runs the 8 test cases |
| `npm run demo` | Calls all 10 customers and builds the schedule |
| `npm run talk` | You play the customer. `npm run talk -- 5` picks visit 5 |
| `npm run show` | Prints the schedule query, the human cases and one saved call |
| `npm run trace:fail` | A run that fails because PostgreSQL is unreachable, for the failed trace |
| `npm test` | Runs all tests |

Each run rebuilds the demo tables with fresh mock data. The latest case results are in [docs/test-results.md](docs/test-results.md).

## LangSmith traces

- [Successful run](https://smith.langchain.com/public/dc4e3f27-00fd-4494-8cff-bbeece5f223c/r): a customer replies in Hindi, asks the visit charge and moves the visit
- [Failed run](https://smith.langchain.com/public/9f5fbd04-39bf-4199-bc5f-55f8c57ea0fc/r): PostgreSQL is unreachable, so nothing is saved

## Which data goes where, and why

**PostgreSQL** holds customers, visits, technicians, the waiting list, call responses and the schedule. These records have fixed fields and depend on each other, and the schedule needs strict rules. The table definitions are in `db/schema.sql`, and the schedule query is `db/schedule_by_technician.sql`.

**MongoDB** holds call transcripts, extracted JSON and decision logs. Every call has a different length and shape, and we read it back as one whole document. To find cases sent to a person:

```js
db.decision_logs.find({ needsHuman: true }).sort({ priority: -1 })
```

## No double booking

The `schedule` table has `UNIQUE (technician_id, visit_date, slot)`, so PostgreSQL refuses a second booking even if the code has a bug or two calls book at the same moment. `bookSlot` in `src/db.js` then tries another technician. A test sends six customers for two free places and checks that exactly two get them.

## Choices worth knowing

- **The final decision uses plain rules, not the AI model.** The model reads what people say. `src/decide.js` decides, so each reason is clear and repeatable.
- **Safety words are checked before the model.** "Burning smell" and "do not call me" work even if the model is down.
- **RAG answers only from `data/faq.md`.** It finds the closest sections with embeddings and cosine similarity, then answers from them. The final repair price always goes to a person, because a wrong price is worse than none.
- **Held or freed?** The slot is held when we are unsure, such as no answer. It is freed when the customer clearly will not be there.

## Limits

- The free Gemini plan allowed 15 requests a minute for `gemini-3.5-flash-lite` when I tested. Wait a minute between `npm run cases` and `npm run demo`. If the limit is hit, those customers go to a person.
- Safety rules are cautious. "No burning smell" is also sent to a person.
- Each model call may take at most 15 seconds, then the case goes to a person.
- Calls are simulated in text and run one after another.
- Only tomorrow can be booked. Other days go to a person.
- Waiting-list customers are given a slot but still need a confirmation call.
- Offline mode knows common phrases only. Gemini handles a wider range.

## Training samples

`data/training.jsonl` has 10 examples that turn Hindi or English replies into the JSON format. They are also used as examples in the Gemini prompt. No model was trained.

AI coding tools were used to build this project.
