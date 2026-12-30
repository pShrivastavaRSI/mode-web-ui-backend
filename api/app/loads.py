"""Load list: builds the SQL, runs it and maps the rows. Kept apart from the web layer so it can be tested alone."""

from __future__ import annotations

from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol

from app.config import Settings
from app.mapping import row_to_load

SQL_PATH = Path(__file__).parent / "queries" / "loads_list.sql"
MAX_LIMIT = 500


class Runner(Protocol):
    def query(self, statement: str, params: dict[str, Any]) -> list[dict[str, Any]]: ...


@lru_cache(maxsize=1)
def _template() -> str:
    return SQL_PATH.read_text(encoding="utf-8")


STATUS_FILTER = """JOIN (
    SELECT row_id, max_by(new_val, to_timestamp(mod_time)) AS status
    FROM ${silver}.btms_factedithistoryloadsh_status
    WHERE row_id IN (SELECT id FROM l) AND table_field = 'status'
    GROUP BY row_id
  ) sf ON sf.row_id = l.id AND upper(sf.status) = upper(:status)"""


def build_sql(settings: Settings, limit: int, offset: int, with_status: bool = False) -> str:
    if not (1 <= limit <= MAX_LIMIT) or offset < 0:
        raise ValueError("limit must be 1..500 and offset 0 or more")
    return (
        _template()
        .replace("${status_filter}", STATUS_FILTER if with_status else "")
        .replace("${limit}", str(int(limit)))
        .replace("${offset}", str(int(offset)))
        .replace("${silver}", settings.silver_schema)
        .replace("${serving}", settings.serving_schema)
    )


def list_loads(
    runner: Runner,
    settings: Settings,
    *,
    customer_id: int | None = None,
    created_from: date | None = None,
    created_to: date | None = None,
    status: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> dict[str, Any]:
    start = created_from or date.fromisoformat(settings.default_created_from)
    end = created_to or (date.today() + timedelta(days=1))  # exclusive end
    if end <= start:
        raise ValueError("created_to must be after created_from")
    params: dict[str, Any] = {
        "customer_id": customer_id or settings.default_customer_id,
        "created_from": start.isoformat(),
        "created_to": end.isoformat(),
    }
    wanted_status = status.strip() if status and status.strip() else None
    if wanted_status:
        params["status"] = wanted_status
    rows = runner.query(build_sql(settings, limit, offset, with_status=bool(wanted_status)), params)
    total = int(rows[0]["total_count"]) if rows else 0
    return {
        "loads": [row_to_load(r, settings.ui_defaults) for r in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }
