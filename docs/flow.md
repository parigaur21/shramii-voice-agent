# Flow diagram

```mermaid
flowchart TD
    Start([Start]) --> Next[Take next visit]
    Next -->|visit found| Call[Calling agent<br/>1 confirm, 2 cancel, 3 reschedule]
    Next -->|no visits left| Fill[Fill free slots<br/>from the waiting list]
    Fill --> Done([End])

    Call -->|1 or 3| Detail[Detail agent<br/>reply to JSON]
    Call -->|2, no answer, wrong key twice,<br/>do not call, danger| Decide

    Detail -->|something missing or unclear| Detail
    Detail -->|customer asks a question| Faq[FAQ search, RAG]
    Faq -->|more to ask| Detail
    Faq -->|done| Decide
    Detail -->|done, danger, cancel,<br/>do not call, model error| Decide[Decision agent<br/>updates the schedule]

    Decide -->|clear| Save[Save call and reason]
    Decide -->|unclear or urgent| Human[Human handoff]
    Human --> Save
    Save --> Next

    Call -.-> PG[(PostgreSQL)]
    Decide -.-> PG
    Fill -.-> PG
    Save -.-> MG[(MongoDB)]
```

The detail agent asks at most 4 questions, so a call cannot loop forever.
