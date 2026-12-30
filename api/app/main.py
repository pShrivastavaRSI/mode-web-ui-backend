"""MODE load journey API. Run locally:  uvicorn app.main:app --port 8787 --reload   (docs at /docs)

When a built dashboard is in ./static (see README), the same app also serves the screens at /, so the deployed
Databricks App has one address and needs no CORS.
"""

from __future__ import annotations

import logging
from datetime import date
from functools import lru_cache

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app import reference
from app.config import Settings, load_settings
from app.loads import MAX_LIMIT, Runner, list_loads

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("load_journey_api")

USER_TOKEN_HEADER = "x-forwarded-access-token"  # set by Databricks Apps when user authorization is on


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return load_settings()


@lru_cache(maxsize=1)
def _shared_runner() -> Runner:
    from app.db import SqlRunner

    s = get_settings()
    return SqlRunner(warehouse_id=s.warehouse_id, profile=s.databricks_profile)


def get_runner(request: Request) -> Runner:
    """Run as the signed-in user when the app passes their token (USE_USER_TOKEN=true), else one shared runner."""
    s = get_settings()
    token = request.headers.get(USER_TOKEN_HEADER)
    if s.use_user_token:
        if not token:
            raise HTTPException(status_code=401, detail="No user token: turn on user authorization for this app")
        from app.db import SqlRunner

        return SqlRunner(warehouse_id=s.warehouse_id, host=s.databricks_host, user_token=token)
    return _shared_runner()


app = FastAPI(title="MODE load journey API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["*"],
)


@app.get("/loads", summary="Load list for the dashboard")
def get_loads(
    customer_id: int | None = Query(None, description="BTMS customer id; default from DEFAULT_CUSTOMER_ID (Haleon 62080)"),
    created_from: date | None = Query(None, description="Loads created on or after this date (default DEFAULT_CREATED_FROM)"),
    created_to: date | None = Query(None, description="Loads created before this date (default tomorrow)"),
    status: str | None = Query(None, description="Current BTMS status, e.g. BOOKED, DELIVERED"),
    limit: int = Query(100, ge=1, le=MAX_LIMIT),
    offset: int = Query(0, ge=0),
    settings: Settings = Depends(get_settings),
    runner: Runner = Depends(get_runner),
):
    try:
        return list_loads(
            runner,
            settings,
            customer_id=customer_id,
            created_from=created_from,
            created_to=created_to,
            status=status,
            limit=limit,
            offset=offset,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:  # Databricks or network problem
        log.exception("GET /loads failed")
        raise HTTPException(status_code=502, detail="Could not read loads from Databricks") from exc


def _reference(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except ValueError:
        raise
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        log.exception("%s failed", fn.__name__)
        raise HTTPException(status_code=502, detail="Could not read data from Databricks") from exc


@app.get("/create-load-sample", summary="Newest priced load of the customer, as a create-load input")
def get_create_load_sample(
    customer_id: int | None = Query(None),
    settings: Settings = Depends(get_settings),
    runner: Runner = Depends(get_runner),
):
    return _reference(reference.create_load_sample, runner, settings, customer_id)


@app.get("/carrier-recommendations", summary="Carriers that ran the lane most in the last 12 months")
def get_carrier_recommendations(
    src: str | None = Query(None, description="Origin CITY|ST; default the create-load sample's lane"),
    dest: str | None = Query(None, description="Destination CITY|ST"),
    customer_id: int | None = Query(None),
    max_carriers: int = Query(3, ge=1, le=20),
    settings: Settings = Depends(get_settings),
    runner: Runner = Depends(get_runner),
):
    try:
        return _reference(reference.carrier_recommendations, runner, settings, src, dest, customer_id, max_carriers)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/health", summary="Load and service health for the customer (last N days)")
def get_health(
    customer_id: int | None = Query(None),
    days: int = Query(28, ge=1, le=365),
    max_routes: int = Query(5, ge=1, le=50),
    settings: Settings = Depends(get_settings),
    runner: Runner = Depends(get_runner),
):
    return _reference(reference.health, runner, settings, customer_id, days, max_routes)


@app.get("/api-health", summary="Liveness check")
def api_health():
    return {"ok": True}


# The built dashboard (index.html, assets, data/*.json). Mounted last so the API routes above win.
if get_settings().static_dir:
    app.mount("/", StaticFiles(directory=get_settings().static_dir, html=True), name="dashboard")
