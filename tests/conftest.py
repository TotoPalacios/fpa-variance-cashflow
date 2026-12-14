"""shared pytest fixtures for fpa engine test suite."""

from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pandas as pd
import pytest

from fpa_engine.data_gen import DEFAULT_SEED, generate_and_save
from fpa_engine.warehouse import FPAWarehouse


@pytest.fixture(scope="session")
def parquet_data_dir(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """generate deterministic parquet files once per test session."""
    data_dir = tmp_path_factory.mktemp("fpa_data")
    generate_and_save(output_dir=data_dir, seed=DEFAULT_SEED)
    return data_dir


@pytest.fixture(scope="session")
def warehouse(parquet_data_dir: Path) -> Generator[FPAWarehouse, None, None]:
    """provide an in-memory duckdb warehouse bound to session parquet files."""
    with FPAWarehouse(data_dir=parquet_data_dir) as wh:
        yield wh


@pytest.fixture(scope="session")
def actuals_df(warehouse: FPAWarehouse) -> pd.DataFrame:
    """return full 24-month actuals dataframe."""
    return warehouse.get_actuals()


@pytest.fixture(scope="session")
def budget_df(warehouse: FPAWarehouse) -> pd.DataFrame:
    """return full 24-month budget dataframe."""
    return warehouse.get_budget()


@pytest.fixture(scope="session")
def monthly_grain_df(warehouse: FPAWarehouse) -> pd.DataFrame:
    """return joined actual vs budget grain mart."""
    return warehouse.get_monthly_grain()
