"""tests for fastapi backend endpoints, live reconciliation, and empty filter guards."""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from api import RECON_TOL, app


def _assert_no_nan_or_inf(obj: Any) -> None:
    """recursively verify json payload contains zero nan or infinite floats."""
    if isinstance(obj, float):
        assert math.isfinite(obj), f"non-finite float found: {obj}"
    elif isinstance(obj, dict):
        for val in obj.values():
            _assert_no_nan_or_inf(val)
    elif isinstance(obj, list):
        for item in obj:
            _assert_no_nan_or_inf(item)


@pytest.fixture(scope="module")
def client() -> TestClient:
    """provide a fastapi testclient with startup lifespan executed."""
    with TestClient(app) as tc:
        yield tc


def test_metadata_endpoint(client: TestClient) -> None:
    """verify metadata returns dynamic warehouse dimensions, presets, and clean audit."""
    resp = client.get("/api/metadata")
    assert resp.status_code == 200
    body = resp.json()
    _assert_no_nan_or_inf(body)

    assert len(body["periods"]) == 24
    assert len(body["quarters"]) == 8
    assert len(body["business_lines"]) == 3
    assert [r["currency"] for r in body["regions"]] == ["USD", "ARS", "BRL", "MXN"]
    assert set(body["scenario_presets"].keys()) == {"Base", "Upside", "Downside"}
    assert body["warehouse_audit"]["passed"] is True
    assert body["warehouse_audit"]["total_nan_inf"] == 0


def test_executive_endpoint_consolidated_and_filtered(client: TestClient) -> None:
    """verify executive endpoint returns valid gaap statements and live residuals."""
    resp = client.get("/api/executive")
    assert resp.status_code == 200
    body = resp.json()
    _assert_no_nan_or_inf(body)

    assert body["empty"] is False
    assert body["reconciliation"]["passed"] is True
    assert body["reconciliation"]["max_residual"] <= RECON_TOL
    assert len(body["monthly_statements"]) == 24
    assert len(body["quarterly_statements"]) == 8
    assert "budget_net_revenue_usd" in body["monthly_statements"][0]
    assert "mom_growth_pct" in body["kpis"]
    assert abs(sum(r["share_pct"] for r in body["segment_share"]) - 1.0) <= RECON_TOL
    assert len(body["quarterly_variance"]) == 4
    assert body["local_entities_count"] > 0

    # verify single-region isolation works cleanly
    arg_resp = client.get("/api/executive", params={"currencies": "ARS"})
    assert arg_resp.status_code == 200
    arg_body = arg_resp.json()
    assert arg_body["empty"] is False
    assert arg_body["reconciliation"]["passed"] is True
    assert arg_body["kpis"]["net_revenue_usd"] < body["kpis"]["net_revenue_usd"]


@pytest.mark.parametrize("metric", ["revenue", "gross_profit"])
def test_variance_endpoint_reconciliation(client: TestClient, metric: str) -> None:
    """verify pvm + fx variance endpoint reconciles within 1e-6 for revenue and gross profit."""
    resp = client.get("/api/variance", params={"metric": metric})
    assert resp.status_code == 200
    body = resp.json()
    _assert_no_nan_or_inf(body)

    assert body["empty"] is False
    assert body["reconciliation"]["passed"] is True
    assert body["reconciliation"]["max_residual"] <= RECON_TOL
    assert len(body["waterfall"]) == 6

    usd_resp = client.get("/api/variance", params={"metric": metric, "currencies": "USD"})
    assert usd_resp.status_code == 200
    usd_body = usd_resp.json()
    assert abs(usd_body["summary"]["fx_effect_usd"]) <= RECON_TOL


def test_forecast_endpoint_presets_and_custom_assumptions(client: TestClient) -> None:
    """verify forecast endpoint supports presets, custom drivers, and gaap identity checks."""
    resp = client.post("/api/forecast", json={"preset": "Base"})
    assert resp.status_code == 200
    body = resp.json()
    _assert_no_nan_or_inf(body)

    assert body["empty"] is False
    assert body["reconciliation"]["passed"] is True
    assert body["reconciliation"]["max_residual"] <= RECON_TOL
    assert len(body["monthly_statement"]) == 18
    assert len(body["scenario_comparison"]) == 3

    comp = {row["scenario"]: row for row in body["scenario_comparison"]}
    assert comp["Upside"]["ending_cash_usd"] > comp["Base"]["ending_cash_usd"]
    assert comp["Base"]["ending_cash_usd"] > comp["Downside"]["ending_cash_usd"]

    bad_resp = client.post("/api/forecast", json={"preset": "NonExistent"})
    assert bad_resp.status_code == 422


def test_monte_carlo_endpoint_bands_and_tornado(client: TestClient) -> None:
    """verify monte carlo endpoint returns monotonic p10/p50/p90 bands and sorted tornado."""
    resp = client.post(
        "/api/monte-carlo",
        json={"n_paths": 300, "seed": 42, "tornado_target": "fcf"},
    )
    assert resp.status_code == 200
    body = resp.json()
    _assert_no_nan_or_inf(body)

    assert body["empty"] is False
    assert len(body["bands"]) == 18
    assert len(body["tornado"]) == 8
    for row in body["bands"]:
        assert row["cash_p10_usd"] <= row["cash_p50_usd"] <= row["cash_p90_usd"]
        assert "cash_det_usd" in row

    spreads = [row["spread_usd"] for row in body["tornado"]]
    assert spreads == sorted(spreads, reverse=True)


def test_unit_economics_endpoint(client: TestClient) -> None:
    """verify unit economics endpoint returns weighted kpis, trend, and segment breakdown."""
    resp = client.get("/api/unit-economics")
    assert resp.status_code == 200
    body = resp.json()
    _assert_no_nan_or_inf(body)

    assert body["empty"] is False
    assert body["kpis"]["active_users"] > 0
    assert len(body["ltv_cac_trend"]) == 24
    assert len(body["segment_summary"]) == 12


def test_empty_filter_handling_across_endpoints(client: TestClient) -> None:
    """verify empty filter selections return clean empty responses instead of errors."""
    for url in ("/api/executive", "/api/variance", "/api/unit-economics"):
        resp = client.get(url, params={"business_lines": "__none__"})
        assert resp.status_code == 200
        assert resp.json()["empty"] is True

    fc_resp = client.post("/api/forecast", json={"business_lines": []})
    assert fc_resp.status_code == 200
    assert fc_resp.json()["empty"] is True

    mc_resp = client.post("/api/monte-carlo", json={"currencies": []})
    assert mc_resp.status_code == 200
    assert mc_resp.json()["empty"] is True


def test_health_and_optional_spa_serving(client: TestClient) -> None:
    """verify health check always responds ok and spa root serves when built."""
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    dist_index = Path(__file__).resolve().parent.parent / "frontend" / "dist" / "index.html"
    if dist_index.is_file():
        root = client.get("/")
        assert root.status_code == 200
        assert "text/html" in root.headers.get("content-type", "")
        missing_api = client.get("/api/does-not-exist")
        assert missing_api.status_code == 404
