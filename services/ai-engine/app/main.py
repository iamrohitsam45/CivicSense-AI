import hmac
import os
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from .model import train_and_predict

app = FastAPI(title="CivicSense AI engine", version="0.1.0")


def authorize(authorization: Annotated[str, Header()] = "") -> None:
    token = os.environ.get("AI_ENGINE_TOKEN", "")
    # Refuse to run open: an unset token rejects everything.
    if not token or not hmac.compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(401, "invalid token")


class Query(BaseModel):
    category: str = Field(max_length=40)
    severity: str = Field(max_length=20)


class Row(Query):
    hours: float = Field(ge=0, le=24 * 365 * 5, allow_inf_nan=False)


class Request(BaseModel):
    history: list[Row] = Field(max_length=20_000)
    queries: list[Query] = Field(max_length=500)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/v1/resolution-time", dependencies=[Depends(authorize)])
def resolution_time(body: Request) -> dict:
    try:
        return train_and_predict(
            [(r.category, r.severity) for r in body.history],
            [r.hours for r in body.history],
            [(q.category, q.severity) for q in body.queries],
        )
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
