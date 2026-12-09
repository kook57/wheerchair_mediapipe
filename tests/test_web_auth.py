"""验证网页登录和退出状态，账号服务使用测试替身。"""

import re

import web_auth
from hardware.serial_link import WheelchairLink
from server import RemoteControl, create_app


def csrf_token(response):
    return re.search(r'name="csrf_token" value="([^"]+)"', response.get_data(as_text=True))[1]


def test_login_and_logout_protect_the_dashboard(monkeypatch):
    calls = []

    def authenticate(action, fields):
        calls.append((action, fields))
        return {"username": fields["username"], "token": "upstream-only-token"}, 200

    monkeypatch.setattr(web_auth, "request_account", authenticate)
    client = create_app(RemoteControl(WheelchairLink())).test_client()

    assert client.get("/").location == "/login"
    assert client.get("/api/status").status_code == 200
    form = client.get("/login")
    fields = {"username": "00123", "password": "local"}
    assert client.post("/login", data=fields).status_code == 400
    assert not calls

    login = client.post("/login", data={**fields, "csrf_token": csrf_token(form)})
    assert login.status_code == 303
    assert calls == [("login", fields)]
    with client.session_transaction() as session:
        assert session["web_username"] == "00123"
        assert "local" not in str(session)
        assert "upstream-only-token" not in str(session)

    dashboard = client.get("/")
    assert dashboard.status_code == 200
    assert dashboard.headers["Cache-Control"] == "no-store"
    assert "00123" in dashboard.get_data(as_text=True)
    assert client.post("/logout").status_code == 400
    assert client.post("/logout", data={"csrf_token": csrf_token(dashboard)}).status_code == 303
    assert client.get("/").location == "/login"


def test_registration_uses_java_and_reports_duplicate_username(monkeypatch):
    calls = []

    def register(action, fields):
        calls.append((action, fields))
        return None, 409

    monkeypatch.setattr(web_auth, "request_account", register)
    client = create_app(RemoteControl(WheelchairLink())).test_client()
    fields = {"username": "localuser", "password": "sample-pass", "nickname": "本地测试"}
    form = client.get("/register")
    reply = client.post("/register", data={**fields, "csrf_token": csrf_token(form)})
    assert reply.status_code == 409
    assert "该用户名已注册" in reply.get_data(as_text=True)
    assert "sample-pass" not in reply.get_data(as_text=True)
    assert calls == [("register", fields)]
