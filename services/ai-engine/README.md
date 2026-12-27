# AI engine (optional)

A small FastAPI service that predicts how long complaints take to fix. The API uses its own simpler model when this is not running.

```bash
pip install -e '.[dev]'
AI_ENGINE_TOKEN=choose-a-token uvicorn app.main:app --port 8000
python -m pytest
```

Set `AI_ENGINE_URL` and the same `AI_ENGINE_TOKEN` for the API. The service keeps nothing: each request carries its own history, and the reply includes error measured on held-out data next to a baseline.
