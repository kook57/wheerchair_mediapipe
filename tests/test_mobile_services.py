from urllib.error import HTTPError

import pytest

import mobile_services
from hardware.serial_link import WheelchairLink
from server import RemoteControl, create_app


@pytest.fixture
def mobile_client(monkeypatch):
    calls = []

    def fetch(url, fields=None, *, authorization=None):
        calls.append((url, fields, authorization))
        if url.endswith("/user/info"):
            if authorization != "Bearer fixture-token":
                raise HTTPError(url, 401, "Unauthorized", None, None)
            return {"username": "fixture"}
        if url.startswith(mobile_services.MAP_URL):
            return {"status": 0, "result": {"routes": [{"distance": 1500, "duration": 24}]}}
        if url.endswith("/alarm.json"):
            return {"results": []}
        return {"results": [{"now": {"temperature": 21}}]}

    monkeypatch.setattr(mobile_services, "fetch_json", fetch)
    app = create_app(RemoteControl(WheelchairLink(None)))
    app.config.update(MOBILE_TENCENT_MAP_KEY="fixture-map", MOBILE_SENIVERSE_KEY="fixture-weather")
    return app.test_client(), calls


def test_mobile_route_requires_account_and_valid_coordinates(mobile_client):
    client, calls = mobile_client
    path = "/api/mobile/route?from=26.1,106.1&to=26.2,106.2"
    assert client.get(path).status_code == 401
    assert not calls
    assert client.get(path, headers={"Authorization": "Bearer wrong-token"}).status_code == 401
    assert len(calls) == 1
    invalid = client.get("/api/mobile/route?from=NaN,106.1&to=26.2,106.2",
                         headers={"Authorization": "Bearer fixture-token"})
    assert invalid.status_code == 400
    assert len(calls) == 2


def test_mobile_route_uses_server_key_and_returns_private_response(mobile_client):
    client, calls = mobile_client
    response = client.get("/api/mobile/route?from=26.1,106.1&to=26.2,106.2&key=ignore",
                          headers={"Authorization": "Bearer fixture-token"})
    assert response.status_code == 200
    assert response.json["result"]["routes"][0]["distance"] == 1500
    assert response.headers["Cache-Control"] == "no-store"
    assert b"fixture-map" not in response.data
    assert calls[-1] == (mobile_services.MAP_URL + "/direction/v1/walking/",
                         {"from": "26.100000,106.100000", "to": "26.200000,106.200000", "key": "fixture-map"},
                         None)


def test_mobile_weather_keeps_empty_alerts_and_ignores_unconfigured_key(mobile_client):
    client, calls = mobile_client
    headers = {"Authorization": "Bearer fixture-token"}
    response = client.get("/api/mobile/weather/alarm", headers=headers)
    assert response.json == {"results": []}
    assert calls[-1] == (mobile_services.WEATHER_URL + "/alarm.json",
                         {"location": "guiyang", "key": "fixture-weather"}, None)
    app = client.application
    app.config["MOBILE_SENIVERSE_KEY"] = ""
    assert client.get("/api/mobile/weather/now", headers=headers).status_code == 503
    assert len(calls) == 3
