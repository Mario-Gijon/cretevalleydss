import asyncio
from fractions import Fraction

import httpx

from core.application import create_application
from models.private_weight_grid import ADAPTERS


def test_grid_route_rejects_unknown_oversize_and_invalid_requests(monkeypatch):
    async def inline(function, *args):
        return function(*args)

    monkeypatch.setattr("api.routers.private_weight_grid.run_in_threadpool", inline)
    calculate = ADAPTERS["edas"][0]
    e = calculate([[Fraction(2), Fraction(4)], [Fraction(3), Fraction(2)]],
                  [.6, .4], ["max", "min"], ["A", "B"], ["x", "y"])["edasRanking"]

    async def run():
        transport = httpx.ASGITransport(app=create_application())
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            path = "/experimental-lab/numeric-weights/grid-batch/"
            response = await client.post(path + "edas", json={"evidence": e, "variants": [
                {"hash": "a" * 64, "weights": [.6, .4]}]})
            assert response.json()["data"]["variants"][0]["status"] == "valid"
            assert (await client.post(path + "topsis", json={})).status_code == 422
            assert (await client.post(path + "edas", json={})).status_code == 422
            assert (await client.post(path + "edas", content=b"x" * (4 * 1024 * 1024 + 1))).status_code == 413
    asyncio.run(run())
