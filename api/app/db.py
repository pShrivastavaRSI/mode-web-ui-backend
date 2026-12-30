"""Runs parameterised SQL on a Databricks SQL warehouse through the Statement Execution API (databricks-sdk).

Authentication comes from the Databricks SDK's normal chain: a CLI profile (DATABRICKS_PROFILE, your own login for
local development) or, later, a service principal's environment variables. No token is stored in code.
"""

from __future__ import annotations

import logging
import time
from decimal import Decimal
from typing import Any

log = logging.getLogger(__name__)

_NUMERIC = {"BYTE", "SHORT", "INT", "LONG"}
_FLOAT = {"FLOAT", "DOUBLE"}


def _convert(value: str | None, type_name: str) -> Any:
    """JSON_ARRAY results arrive as strings: turn them into Python values by column type."""
    if value is None:
        return None
    if type_name in _NUMERIC:
        return int(value)
    if type_name in _FLOAT:
        return float(value)
    if type_name == "DECIMAL":
        return Decimal(value)
    if type_name == "BOOLEAN":
        return value.lower() == "true"
    return value  # STRING, TIMESTAMP, DATE stay as text (ISO format)


class SqlRunner:
    """profile: a CLI profile (local development).
    host + user_token: run as the signed-in user of a Databricks App (user authorization), so the app needs no data
    permissions of its own. Neither: the SDK's default chain (e.g. the app's service principal)."""

    def __init__(
        self,
        warehouse_id: str,
        profile: str | None = None,
        timeout_s: int = 120,
        host: str | None = None,
        user_token: str | None = None,
    ):
        from databricks.sdk import WorkspaceClient  # imported here so tests can run without the SDK

        if user_token:
            self._client = WorkspaceClient(host=host, token=user_token, auth_type="pat")
        elif profile:
            self._client = WorkspaceClient(profile=profile)
        else:
            self._client = WorkspaceClient()
        self._warehouse_id = warehouse_id
        self._timeout_s = timeout_s

    def query(self, statement: str, params: dict[str, Any]) -> list[dict[str, Any]]:
        from databricks.sdk.service.sql import (
            Disposition,
            Format,
            StatementParameterListItem,
            StatementState,
        )

        items = [
            StatementParameterListItem(
                name=name,
                value=None if value is None else str(value),
                type="INT" if isinstance(value, int) and not isinstance(value, bool) else "STRING",
            )
            for name, value in params.items()
        ]
        api = self._client.statement_execution
        resp = api.execute_statement(
            statement=statement,
            warehouse_id=self._warehouse_id,
            parameters=items,
            wait_timeout="50s",
            format=Format.JSON_ARRAY,
            disposition=Disposition.INLINE,
        )
        deadline = time.monotonic() + self._timeout_s
        while resp.status.state in (StatementState.PENDING, StatementState.RUNNING):
            if time.monotonic() > deadline:
                api.cancel_execution(resp.statement_id)
                raise TimeoutError(f"statement {resp.statement_id} did not finish in {self._timeout_s}s")
            time.sleep(1)
            resp = api.get_statement(resp.statement_id)
        if resp.status.state != StatementState.SUCCEEDED:
            err = resp.status.error
            raise RuntimeError(f"SQL failed ({resp.status.state}): {err.message if err else 'no message'}")

        cols = [(c.name, (c.type_name.value if c.type_name else "STRING")) for c in resp.manifest.schema.columns]
        rows: list[list[str | None]] = list(resp.result.data_array or []) if resp.result else []
        chunk = resp.result.next_chunk_index if resp.result else None
        while chunk is not None:
            part = api.get_statement_result_chunk_n(resp.statement_id, chunk)
            rows.extend(part.data_array or [])
            chunk = part.next_chunk_index
        log.info("statement %s returned %d rows", resp.statement_id, len(rows))
        return [{name: _convert(v, t) for (name, t), v in zip(cols, row)} for row in rows]
