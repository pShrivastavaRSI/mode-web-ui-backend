"""Settings from environment variables (and an optional .env file next to the app folder).

Nothing secret lives in code. For local development the service uses your own Databricks CLI login
(DATABRICKS_PROFILE, e.g. modeglobal). Later a service principal can be used by changing these settings only.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IDENT_RE = re.compile(r"^[A-Za-z_][\w]*\.[A-Za-z_][\w]*$")


def _load_dotenv(path: Path) -> None:
    """Minimal .env reader: KEY=VALUE lines, # comments. Existing environment variables win."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def _schema(name: str, value: str) -> str:
    if not IDENT_RE.match(value):
        raise ValueError(f"{name} must look like catalog.schema, got {value!r}")
    return value


@dataclass(frozen=True)
class Settings:
    databricks_profile: str | None
    warehouse_id: str
    silver_schema: str
    serving_schema: str
    default_customer_id: int
    default_created_from: str
    cors_origins: list[str]
    ui_defaults: dict = field(default_factory=dict)
    use_user_token: bool = False
    databricks_host: str | None = None
    static_dir: Path | None = None


def load_settings() -> Settings:
    _load_dotenv(ROOT / ".env")
    warehouse = os.environ.get("DATABRICKS_WAREHOUSE_ID", "").strip()
    if not warehouse:
        raise RuntimeError("DATABRICKS_WAREHOUSE_ID is not set (see .env.example)")
    defaults_path = ROOT / "config" / "ui_defaults.json"
    return Settings(
        databricks_profile=os.environ.get("DATABRICKS_PROFILE") or None,
        warehouse_id=warehouse,
        silver_schema=_schema("SILVER_SCHEMA", os.environ.get("SILVER_SCHEMA", "modedw_prod.silver")),
        serving_schema=_schema("SERVING_SCHEMA", os.environ.get("SERVING_SCHEMA", "agentic_freight_dev.serving")),
        default_customer_id=int(os.environ.get("DEFAULT_CUSTOMER_ID", "62080")),
        default_created_from=os.environ.get("DEFAULT_CREATED_FROM", "2026-04-01"),
        cors_origins=[o.strip() for o in os.environ.get("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()],
        ui_defaults=json.loads(defaults_path.read_text(encoding="utf-8")),
        use_user_token=os.environ.get("USE_USER_TOKEN", "false").strip().lower() == "true",
        databricks_host=os.environ.get("DATABRICKS_HOST") or None,
        static_dir=(ROOT / "static") if (ROOT / "static" / "index.html").exists() else None,
    )
