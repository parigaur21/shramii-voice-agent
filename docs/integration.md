# Integration design

How this would plug into an existing booking platform. This is a design only, not built.

```mermaid
flowchart LR
    Platform[Booking platform] -->|visits for tomorrow| API[Agent API]
    API --> Queue[Call queue]
    Queue --> Worker[LangGraph worker]
    Worker <-->|place call| Phone[Twilio or Exotel]
    Phone -->|key press and speech webhooks| API
    Worker --> PG[(PostgreSQL)]
    Worker --> MG[(MongoDB)]
    Worker -->|result webhook| Platform
    Worker -->|unclear or urgent| Desk[Support desk]
```

## APIs and webhooks

| Direction | Endpoint | Purpose |
|---|---|---|
| Platform to agent | `POST /v1/call-batches` | Send tomorrow's visits. Returns a batch id |
| Platform to agent | `GET /v1/visits/{id}/result` | Read one result |
| Phone to agent | `POST /webhooks/phone/key` | Key pressed |
| Phone to agent | `POST /webhooks/phone/speech` | Customer's words as text |
| Phone to agent | `POST /webhooks/phone/status` | No answer, busy or ended |
| Agent to platform | `visit.confirmed`, `visit.rescheduled`, `visit.cancelled`, `visit.needs_human` | Result of each call |

## Tables

The platform stays the owner of customers and visits. The agent keeps its own copy with the platform's id, plus two new tables:

- `webhook_events (event_id PRIMARY KEY, received_at)`: skips an event that arrives twice.
- `outbox (id, event, payload, sent_at)`: results waiting to be sent, saved in the same transaction as the schedule change.

## When something fails

| Failure | What happens |
|---|---|
| Same webhook arrives twice | `event_id` already exists, so it is ignored |
| Customer does not answer | One more try, then a person. The slot is held |
| Phone service is down | Calls stay in the queue and retry with longer waits, only in allowed calling hours |
| AI model is slow or down | Two retries, then a person. Safety words still work, because they use plain rules |
| PostgreSQL is down | The call is not marked done, so it runs again later |
| MongoDB is down | The schedule is already safe in PostgreSQL. The log is written again from the outbox |
| Platform webhook fails | The outbox retries. After 24 hours the support desk is alerted |
| Two calls want the last slot | The UNIQUE rule lets one win. The other customer is offered another slot or a person |

## Security and privacy

- Webhooks are signed, and the signature is checked before anything is read.
- Phone numbers are never sent to the AI model or written to logs. The model sees only the customer's words, which can include a landmark.
- "Do not call me again" is saved at once, sent to the platform, and checked before every call.
