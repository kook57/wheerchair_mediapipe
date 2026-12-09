"""Flask 网页登录与注册，账号验证、密码哈希和持久化由 Java 服务负责。"""

import json
import os
from datetime import timedelta
from secrets import compare_digest, token_urlsafe
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

from flask import Blueprint, Flask, abort, current_app, redirect, render_template, request, session, url_for
from flask import Request as FlaskRequest


accounts = Blueprint("accounts", __name__)
account_opener = build_opener(ProxyHandler({}))
ACCOUNT_ERRORS = {
    400: "请检查用户名、密码和昵称的格式。",
    401: "用户名或密码错误。",
    409: "该用户名已注册。",
}


class AccountFormRequest(FlaskRequest):
    @property
    def max_content_length(self) -> int | None:
        """为 URL 编码后的中文表单预留空间，保留设备接口的请求大小上限。"""
        if self.blueprint == accounts.name:
            return 4096
        return super().max_content_length


def setup_web_auth(app: Flask) -> None:
    """注册网页会话和账号路由，设备查询与控制接口仍由 server.py 管理。"""
    app.request_class = AccountFormRequest
    app.config.update(
        SECRET_KEY=os.environ.get("WHEELCHAIR_WEB_SECRET") or token_urlsafe(32),
        ACCOUNTS_URL=os.environ.get("WHEELCHAIR_ACCOUNTS_URL", "http://127.0.0.1:8080/api").rstrip("/"),
        SESSION_COOKIE_NAME="wheelchair_dashboard",
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_REFRESH_EACH_REQUEST=False,
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
    )
    app.jinja_env.globals["account_csrf"] = account_csrf
    app.register_blueprint(accounts)


def account_csrf() -> str:
    """返回当前浏览器会话的表单令牌。"""
    if "account_csrf" not in session:
        session["account_csrf"] = token_urlsafe(32)
    return session["account_csrf"]


def valid_csrf() -> bool:
    expected = session.get("account_csrf")
    submitted = request.form.get("csrf_token", "")
    return bool(expected and compare_digest(expected.encode(), submitted.encode()))


def request_account(action: str, fields: dict[str, str]) -> tuple[dict | None, int]:
    """向本机 Java 发送账号表单，返回已认证用户或 HTTP 错误码。"""
    try:
        upstream = Request(
            f"{current_app.config['ACCOUNTS_URL']}/auth/{action}",
            data=json.dumps(fields).encode(),
            headers={"Content-Type": "application/json", "Accept": "application/json"},
            method="POST",
        )
        with account_opener.open(upstream, timeout=4) as reply:
            payload = json.load(reply)
    except HTTPError as error:
        error.close()
        return None, error.code if error.code in ACCOUNT_ERRORS else 503
    except (OSError, ValueError):
        return None, 503

    user = payload.get("userInfo") if isinstance(payload, dict) else None
    if not isinstance(user, dict) or not isinstance(user.get("username"), str) or not user["username"]:
        return None, 503
    return user, 200


def account_form(action: str):
    """渲染账号表单，校验并提交后仅保存网页展示需要的用户信息。"""
    if "web_username" in session:
        return redirect(url_for("dashboard"))

    username = ""
    nickname = ""
    error = ""
    status = 200
    registering = action == "register"
    if request.method == "POST":
        if not valid_csrf():
            return render_template("account.html", registering=registering, error="请刷新页面后重新提交。"), 400

        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        nickname = request.form.get("nickname", "").strip()
        if not username or len(username) > 64 or not password or len(password.encode()) > 72:
            status = 400
        elif registering and (len(username) < 4 or len(password) < 6 or not nickname or len(nickname) > 80):
            status = 400
        else:
            fields = {"username": username, "password": password}
            if registering:
                fields["nickname"] = nickname
            user, status = request_account(action, fields)
            if user is not None:
                session.clear()
                session.permanent = True
                session["web_username"] = user["username"]
                return redirect(url_for("dashboard"), code=303)
        error = ACCOUNT_ERRORS.get(status, "账号服务暂时不可用，请稍后重试。")

    return render_template(
        "account.html", registering=registering, username=username, nickname=nickname, error=error,
    ), status


@accounts.after_request
def prevent_account_cache(response):
    response.headers["Cache-Control"] = "no-store"
    return response


@accounts.errorhandler(413)
def oversized_form(_error):
    return render_template(
        "account.html", registering=request.endpoint == "accounts.register", error="表单内容过长，请缩短后重试。",
    ), 413


@accounts.route("/login", methods=["GET", "POST"])
def login():
    return account_form("login")


@accounts.route("/register", methods=["GET", "POST"])
def register():
    return account_form("register")


@accounts.post("/logout")
def logout():
    if not valid_csrf():
        abort(400, "表单已失效，请刷新页面。")
    session.clear()
    return redirect(url_for("accounts.login"), code=303)
