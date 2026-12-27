# AI

| Agent | What it does | How |
|---|---|---|
| CivicVision | Drafts title, description, category, severity, confidence | Model, or keyword rules in demo mode |
| Duplicate detection | Suggests similar reports within 250 m and 90 days | Weighted score, below |
| Department routing | Department, ward, priority, unclear cases | Rules |
| Target monitoring | Warns at 75% of the time used, recommends escalation when late | Rules, every 5 minutes |
| Repair verification | Compares before and after photos | Model, plus checks for reused files |
| Civic assistant | Answers from the knowledge base, and looks up your own tickets | Retrieval, then model or direct quote |

No agent can change a complaint. Each returns advice, and a person acts on it.

## Gateway

Every model call goes through `ai/gateway.ts`: daily budget, cache, four at a time, timeout, retries with backoff, strict schema check, usage tracking. If nothing valid comes back, the report goes to a person with an empty draft instead of failing.

## Prompt injection

Text in reports, photos and documents may contain instructions. The protection is structural:

1. Output must match a fixed schema. Extra fields are rejected.
2. Models have no tools and never see account data. Ticket lookups run in ordinary code, limited to the signed-in person.
3. Untrusted text is fenced with a random marker, and angle brackets are neutralised.
4. Source links come from our records, never from model output.
5. Text that looks like an instruction is flagged for review.

## Duplicate score

`0.35 distance + 0.25 category + 0.20 text + 0.10 photo + 0.10 recency`, with a threshold of 0.55. Without a photo the other weights are rescaled. Unrelated categories never match. **These weights are judgement, not learned**, and have not been measured on real reports.

Text vectors are hashed words and three-letter fragments (384 numbers). Photo vectors are a difference hash plus a colour histogram. Both are computed locally at no cost, but they do not understand meaning or translate between languages.

## Predictions

| Prediction | Method | How error is measured |
|---|---|---|
| Time to fix | Median by category and severity, or gradient boosting if the Python service runs | Trained on the oldest 80% of fixes, tested on the newest 20% |
| Reports per day | Best of four simple methods | Six rounds of forecasting 7 unseen days |
| Repeat problems | Three or more reports of one kind within about 110 m in 180 days | A rule, not a prediction |

On one run of the synthetic data the medians missed by about 2.4 days against 2.6 for the overall median, and gradient boosting by 56.8 hours against 62.4. **These numbers describe invented data and say nothing about real accuracy.** The app shows the same warning.
