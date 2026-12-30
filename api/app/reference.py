"""The dashboard's other data files, built from Databricks instead of mock JSON.

Each function returns the same shape as the dashboard's public/data/<name>.json, so the screens do not change.
"""

from __future__ import annotations

from datetime import datetime
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.config import Settings
from app.loads import Runner

QUERIES = Path(__file__).parent / "queries"

# BTMS equipment codes -> the dashboard's equipment groups (rules.json "equipment").
# VR = van or reefer: shown as a dry van, the group a van-or-reefer load can always use.
EQUIPMENT_GROUP = {"DV": "DRY_VAN", "V": "DRY_VAN", "VR": "DRY_VAN", "R": "REEFER", "F": "FLATBED", "FD": "FLATBED"}


@lru_cache(maxsize=None)
def _read(name: str) -> str:
    return (QUERIES / f"{name}.sql").read_text(encoding="utf-8")


def render(name: str, settings: Settings) -> str:
    return _read(name).replace("${silver}", settings.silver_schema).replace("${serving}", settings.serving_schema)


def _iso_z(value: Any) -> str | None:
    """Timestamp -> 2026-12-23T11:00:00Z. BTMS times carry no zone; they are passed through as they are."""
    if value in (None, ""):
        return None
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%dT%H:%M:%SZ")
    text = str(value).replace(" ", "T")
    text = text.split(".")[0].rstrip("Z")
    return text + "Z"


def _city_state(city: Any, state: Any) -> str:
    return f"{str(city or '').strip().upper()}|{str(state or '').strip().upper()}"


def _facility(name: Any, zip_code: Any) -> str:
    return f"{str(name or '').strip().upper()}|{str(zip_code or '').strip()[:5]}"


def create_load_sample(runner: Runner, settings: Settings, customer_id: int | None = None) -> dict[str, Any]:
    """The customer's newest priced load, in the create-load input shape."""
    rows = runner.query(render("create_load_sample", settings), {"customer_id": customer_id or settings.default_customer_id})
    if not rows:
        raise LookupError("No priced load found for this customer")
    r = rows[0]
    equip = str(r.get("equip") or "").strip().upper()
    created = _iso_z(r.get("created"))
    return {
        "customer_id": int(r["customer_id"]),
        "src": _city_state(r.get("ship_city"), r.get("ship_state")),
        "dest": _city_state(r.get("cons_city"), r.get("cons_state")),
        "pickup_time": _iso_z(r.get("pickup_at")),
        "weight": int(float(r.get("load_weight") or 0)),
        "price": round(float(r.get("cust_rate") or 0)),
        "equipment_group": EQUIPMENT_GROUP.get(equip, equip),
        "pickup_facility_id": _facility(r.get("pu_name"), r.get("pu_zip")),
        "delivery_facility_id": _facility(r.get("de_name"), r.get("de_zip")),
        # edi_tender_accepted_at is always empty (1901) for Haleon: the BTMS creation time stands in for it
        "tender_accepted_utc": created,
        "stop_count": int(r.get("stop_count") or 0),
        "load_method": str(r.get("load_method") or "").strip().upper(),
        "as_of_ts": created,
        "mode": "live",
        "source_load_id": str(r["load_id"]),
    }


_KEEP_UPPER = {"LLC", "LP", "LTD", "CO", "USA", "II", "III"}


def _company(name: Any) -> str:
    """MILLENNIUM TRUCKING LLC -> Millennium Trucking LLC"""
    words = str(name or "").split()
    return " ".join(w if w.strip(".,") in _KEEP_UPPER else w.capitalize() for w in words)


def _split_place(value: str, name: str) -> tuple[str, str]:
    parts = [p.strip().upper() for p in str(value or "").split("|")]
    if len(parts) != 2 or not all(parts):
        raise ValueError(f"{name} must look like CITY|ST, got {value!r}")
    return parts[0], parts[1]


def _day(value: Any) -> str:
    text = _iso_z(value)
    if not text:
        return "unknown date"
    d = datetime.strptime(text[:10], "%Y-%m-%d")
    return f"{d.day} {d.strftime('%b %Y')}"


def carrier_recommendations(
    runner: Runner,
    settings: Settings,
    src: str | None = None,
    dest: str | None = None,
    customer_id: int | None = None,
    max_carriers: int = 3,
) -> dict[str, Any]:
    """Carriers that ran the lane most in the last 365 days. Without src/dest: the lane of the create-load sample.

    counterFactor = the carrier's median all-in pay / the customer's all-in total on this lane: a stand-in for the
    Coverage agent's suggestion until that agent's output is available.
    """
    if not (1 <= max_carriers <= 20):
        raise ValueError("max_carriers must be 1..20")
    cid = customer_id or settings.default_customer_id
    lane_from = "the lane you asked for"
    if bool(src) != bool(dest):
        raise ValueError("give both src and dest, or neither")
    if not (src and dest):
        sample = create_load_sample(runner, settings, cid)
        src, dest = sample["src"], sample["dest"]
        lane_from = f"the lane of load {sample['source_load_id']}"
    src_city, src_state = _split_place(src, "src")
    dest_city, dest_state = _split_place(dest, "dest")
    rows = runner.query(
        render("carrier_recommendations", settings),
        {
            "customer_id": cid,
            "src_city": src_city,
            "src_state": src_state,
            "dest_city": dest_city,
            "dest_state": dest_state,
            "max_carriers": max_carriers,
        },
    )
    carriers = []
    for r in rows:
        ratio = r.get("pay_ratio")
        ratio = round(float(ratio), 2) if ratio not in (None, "") else None
        n = int(r.get("loads") or 0)
        pay = f"; paid about {round(ratio * 100)}% of the customer total" if ratio else ""
        carriers.append(
            {
                "name": _company(r["carrier"]),
                "channel": "Email" if r.get("contact_email") else ("Call" if r.get("contact_phone") else "Email"),
                "contact": r.get("contact") or "Dispatch",
                "counterFactor": ratio,
                "note": f"Ran this lane {n} time{'s' if n != 1 else ''} in the last 12 months, last on {_day(r.get('last_load_at'))}{pay}",
                "email": r.get("contact_email"),
                "phone": r.get("contact_phone"),
            }
        )
    return {"lane": f"{src_city}|{src_state} → {dest_city}|{dest_state}", "laneFrom": lane_from, "carriers": carriers}


def _num(value: Any) -> float:
    return float(value) if value not in (None, "") else 0.0


def _pct(part: float, whole: float) -> float | None:
    return round(part / whole * 100, 1) if whole else None


def health(runner: Runner, settings: Settings, customer_id: int | None = None, days: int = 28, max_routes: int = 5) -> dict[str, Any]:
    """Load and service health from BTMS for the last `days` days. Agent figures (decisions, gate paths, change
    reasons) come from the agents' decision log, which has no data yet, so they are returned empty (null)."""
    if not (1 <= days <= 365) or not (1 <= max_routes <= 50):
        raise ValueError("days must be 1..365 and max_routes 1..50")
    cid = customer_id or settings.default_customer_id
    rows = runner.query(render("health", settings), {"customer_id": cid, "days": days, "max_routes": max_routes})
    total = next((r for r in rows if r["kind"] == "total"), None)
    if not total or not int(total.get("loads") or 0):
        raise LookupError(f"No loads in the last {days} days for this customer")
    stops = {r["label"]: r for r in rows if r["kind"] == "stop"}
    targets = settings.ui_defaults.get("healthTargetsPct", {})
    minimum = settings.ui_defaults.get("workflowDefaults", {}).get("minMarginPct", 5)

    def on_time(kind: str) -> tuple[float | None, int]:
        r = stops.get(kind, {})
        measured = int(r.get("measured") or 0)
        return _pct(_num(r.get("on_time")), measured), measured

    pu_pct, pu_n = on_time("PICK")
    de_pct, de_n = on_time("DROP")
    routes = []
    for r in (r for r in rows if r["kind"] == "route"):
        revenue, cost = _num(r.get("revenue")), _num(r.get("carrier_cost"))
        routes.append(
            {
                "route": r["label"],
                "loads": int(r["loads"]),
                "contractPct": round(_num(r.get("contract_loads")) / int(r["loads"]) * 100),
                "avgCarrierCost": round(_num(r.get("avg_carrier_cost"))),
                "marginPct": _pct(revenue - cost, revenue),
            }
        )
    return {
        "illustrative": False,
        "periodLabel": f"last {days} days",
        "customerName": "Haleon" if cid == 62080 else f"Customer {cid}",
        "loadHealth": {
            "loads": int(total["loads"]),
            "contractLoads": int(total.get("contract_loads") or 0),
            "pricedLoads": int(total.get("priced_loads") or 0),
            "revenue": round(_num(total.get("revenue"))),
            "carrierCost": round(_num(total.get("carrier_cost"))),
            "minMarginPct": minimum,
        },
        "service": [
            {"key": "tenderReply", "label": "Tender reply within 90 minutes", "valuePct": None,
             "targetPct": targets.get("tenderReply", 95), "note": "No data: the EDI tender accepted time is empty in BTMS"},
            {"key": "onTimePickup", "label": "On-time pickup", "valuePct": pu_pct,
             "targetPct": targets.get("onTimePickup", 95), "note": f"{pu_n} pickups with an arrival time"},
            {"key": "onTimeDelivery", "label": "On-time delivery", "valuePct": de_pct,
             "targetPct": targets.get("onTimeDelivery", 95), "note": f"{de_n} deliveries with an arrival time"},
        ],
        "routes": routes,
        "decisions": None,
        "paths": [],
        "changeReasons": [],
        "agentNote": "No agent decisions recorded yet: these figures come from the agents' decision log once the agents run.",
    }
