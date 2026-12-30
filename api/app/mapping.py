"""Turns one SQL row into the dashboard's Load shape (see mode-load-journey/src/dao/contracts.js).

Pure functions, no Databricks or web framework, so they are easy to test.

Field groups:
  - silver facts: id, customer, lane, pickup, delivery, trailer, distanceNote, noticeLabel, rateType, rate,
    contractRate (Haleon rate card), convertedToSpot, previousRate
  - agent outputs not available yet: marketRate, openingOffer, spotReason, carriers -> null / empty
  - workflow state not stored yet: approvals, customerConfirm, history, ... -> starting values
Extra fields the contract does not have yet (the screens ignore them): createdAt, pickupAt, deliveryAt, miles,
btmsStatus, btmsStatusAt.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any


def _ts(value: Any) -> datetime | None:
    if value in (None, ""):
        return None
    if isinstance(value, datetime):
        return value
    text = str(value).replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        return None


def _num(value: Any) -> float | None:
    if value in (None, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _money(value: Any) -> int | None:
    n = _num(value)
    return None if n is None else int(round(n))


def place(city: Any, state: Any) -> str:
    city_txt = " ".join(w.capitalize() for w in str(city or "").strip().split())
    state_txt = str(state or "").strip().upper()
    return f"{city_txt} {state_txt}".strip() or "Unknown"


def when_label(ts: datetime | None) -> str:
    """'Thu 7:00 am', like the dashboard's sample loads."""
    if ts is None:
        return "Not on file"
    hour = ts.hour % 12 or 12
    return f"{ts.strftime('%a')} {hour}:{ts.minute:02d} {'am' if ts.hour < 12 else 'pm'}"


def trailer_label(equip: Any, length: Any, labels: dict[str, str]) -> str:
    code = str(equip or "").strip().upper()
    kind = labels.get(code, code.lower() or "trailer not on file")
    feet = _num(length)
    return f"{int(feet)}' {kind}" if feet and feet > 0 else kind


def _duration(hours: float) -> str:
    total = int(round(hours * 60))
    h, m = divmod(total, 60)
    return f"{h} h {m} min" if h else f"{m} min"


def distance_note(miles: Any, pickup: datetime | None, delivery: datetime | None, speed_mph: float) -> str:
    """Miles, driving time at an assumed speed, and the waiting time left between the appointments."""
    m = _num(miles)
    if not m or m <= 0:
        return "Distance not on file"
    drive_h = m / speed_mph
    note = f"{int(round(m))} miles, about {_duration(drive_h)} driving"
    if pickup and delivery:
        wait_h = (delivery - pickup).total_seconds() / 3600 - drive_h
        if wait_h < 0:
            note += ": delivery appointment is earlier than the driving time allows"
        elif wait_h < 0.5:
            note += ": no built-in waiting"
        else:
            note += f": about {int(round(wait_h))} hours of waiting"
    return note


def notice_label(created: datetime | None, pickup: datetime | None) -> str:
    if not created or not pickup:
        return "Not on file"
    hours = (pickup - created).total_seconds() / 3600
    return f"{int(round(hours))} hours"


def rate_type(raw: Any) -> str | None:
    value = str(raw or "").strip().upper()
    return {"CONTRACT": "Contract", "SPOT": "Spot"}.get(value)


def row_to_load(row: dict[str, Any], ui: dict[str, Any]) -> dict[str, Any]:
    wf = ui["workflowDefaults"]
    created = _ts(row.get("created_at"))
    pickup = _ts(row.get("pickup_at"))
    delivery = _ts(row.get("delivery_at"))
    contract_rate = _money(row.get("contract_rate"))
    previous_rate = _money(row.get("previous_rate"))
    return {
        "id": str(row["load_id"]),
        "customer": {"id": row.get("customer_id"), "name": (row.get("customer_name") or "").strip() or "Customer"},
        "lane": f"{place(row.get('ship_city'), row.get('ship_state'))} → {place(row.get('cons_city'), row.get('cons_state'))}",
        "pickup": when_label(pickup),
        "delivery": when_label(delivery),
        "trailer": trailer_label(row.get("equip"), row.get("trailer_length"), ui["equipmentLabels"]),
        "distanceNote": distance_note(row.get("miles"), pickup, delivery, float(ui["assumedSpeedMph"])),
        "noticeLabel": notice_label(created, pickup),
        "rateType": rate_type(row.get("load_rate_type")),
        "contractRate": contract_rate or 0,
        "rate": _money(row.get("cust_rate")) or None,  # 0 in BTMS means not priced yet
        # agent outputs: filled when the Pricing and Coverage agents are connected
        "marketRate": None,
        "openingOffer": None,
        "spotReason": "",
        "carriers": [],
        # silver facts from the edit history
        "convertedToSpot": bool(row.get("converted_to_spot")),
        "previousRate": previous_rate or 0,
        # workflow state: starting values until the state store exists
        "minMarginPct": wf["minMarginPct"],
        "banner": "",
        "approvals": [False, False, False],
        "customerConfirm": {
            "status": "not_sent",
            "sentAt": None,
            "windowHours": wf["customerReplyWindowHours"],
            "extendHours": wf["extendWaitHours"],
            "reminders": 0,
            "skipMinutes": 0,
            "emailText": "",
            "reminderText": "",
            "followUpNote": "",
        },
        "freezeHours": wf["freezeHours"],
        "exhausted": False,
        "reordered": False,
        "tnxPosted": False,
        "history": [],
        "input": None,
        "intakeRows": None,
        # extras for the screens and debugging
        "createdAt": created.isoformat() if created else None,
        "pickupAt": pickup.isoformat() if pickup else None,
        "deliveryAt": delivery.isoformat() if delivery else None,
        "miles": _num(row.get("miles")),
        "btmsStatus": row.get("btms_status"),
        "btmsStatusAt": row.get("btms_status_at"),
    }
