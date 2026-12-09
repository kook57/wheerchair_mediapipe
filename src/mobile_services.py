"""小程序的地图和天气接口。账号由 Java 验证，供应商密钥由 Flask 保管。"""

import json
import os
from math import isfinite
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from flask import Blueprint, abort, current_app, jsonify, request


class NoRedirect(HTTPRedirectHandler):
    """供应商和账号请求都使用配置的目标地址。"""

    def redirect_request(self, *args, **kwargs):
        return None


mobile = Blueprint("mobile", __name__, url_prefix="/api/mobile")
opener = build_opener(ProxyHandler({}), NoRedirect())
MAP_URL = "https://apis.map.qq.com/ws"
WEATHER_URL = "https://api.seniverse.com/v3/weather"
MAX_REPLY_BYTES = 2_000_000


def fetch_json(url: str, fields=None, *, authorization=None):
    if fields:
        url = f"{url}?{urlencode(fields)}"
    headers = {"Accept": "application/json"}
    if authorization is not None:
        headers["Authorization"] = authorization
    with opener.open(Request(url, headers=headers), timeout=4) as response:
        body = response.read(MAX_REPLY_BYTES + 1)
    if len(body) > MAX_REPLY_BYTES:
        raise ValueError("Response too large")
    payload = json.loads(body)
    if not isinstance(payload, dict):
        raise ValueError("Unexpected response type")
    return payload


@mobile.before_request
def require_account():
    """用 Java 的资料接口验证小程序登录令牌。"""
    authorization = request.headers.get("Authorization", "")
    if not authorization.startswith("Bearer ") or not 8 < len(authorization) <= 2048:
        abort(401, "请先登录")
    try:
        profile = fetch_json(f"{current_app.config['ACCOUNTS_URL']}/user/info", authorization=authorization)
    except HTTPError as error:
        error.close()
        if error.code in {401, 403}:
            abort(401, "登录已失效，请重新登录")
        abort(503, "账号服务暂不可用")
    except (OSError, ValueError):
        abort(503, "账号服务暂不可用")
    if not profile.get("username"):
        abort(401, "登录已失效，请重新登录")


@mobile.errorhandler(400)
@mobile.errorhandler(401)
@mobile.errorhandler(502)
@mobile.errorhandler(503)
def api_error(error):
    return jsonify(message=error.description), error.code


@mobile.after_request
def prevent_caching(response):
    response.headers["Cache-Control"] = "no-store"
    return response


def coordinates(value: str, separator: str = ",") -> str:
    try:
        latitude, longitude = map(float, value.split(separator))
        if (isfinite(latitude) and isfinite(longitude)
                and -90 <= latitude <= 90 and -180 <= longitude <= 180):
            return f"{latitude:.6f}{separator}{longitude:.6f}"
    except ValueError:
        pass
    abort(400, "经纬度格式不正确")


def provider_request(base_url, endpoint, key_setting, args):
    key = current_app.config[key_setting]
    if not key:
        abort(503, "该数据服务尚未配置")
    try:
        return fetch_json(base_url + endpoint, {**args, "key": key})
    except HTTPError as error:
        error.close()
        abort(502, "数据服务暂不可用，请检查配置或稍后重试")
    except (OSError, ValueError):
        abort(502, "数据服务暂不可用，请检查配置或稍后重试")


def map_data(endpoint, **args):
    data = provider_request(MAP_URL, endpoint, "MOBILE_TENCENT_MAP_KEY", args)
    if data.get("status") != 0:
        abort(502, "地图服务未返回结果")
    return data


@mobile.get("/address")
def address():
    return jsonify(map_data("/geocoder/v1/", location=coordinates(request.args.get("location", ""))))


@mobile.get("/nearby")
def nearby():
    location = coordinates(request.args.get("location", ""))
    keyword = request.args.get("keyword", "").strip()
    if not keyword or len(keyword) > 50:
        abort(400, "请输入有效的地点关键词")
    return jsonify(map_data("/place/v1/search", boundary=f"nearby({location},1000)", keyword=keyword,
                            page_size=10))


@mobile.get("/route")
def route():
    origin = coordinates(request.args.get("from", ""))
    destination = coordinates(request.args.get("to", ""))
    mode = current_app.config["MOBILE_ROUTE_MODE"]
    return jsonify(map_data(f"/direction/v1/{mode}/", **{"from": origin, "to": destination}))


@mobile.get("/weather/<kind>")
def weather(kind):
    if kind not in {"now", "alarm"}:
        abort(404)
    requested = request.args.get("location")
    location = coordinates(requested, ":") if requested else current_app.config["MOBILE_WEATHER_LOCATION"]
    params = {"location": location}
    if kind == "now":
        params.update(language="zh-Hans", unit="c")
    data = provider_request(WEATHER_URL, f"/{kind}.json", "MOBILE_SENIVERSE_KEY", params)
    if not isinstance(data.get("results"), list):
        abort(502, "天气服务未返回数据")
    return jsonify(data)


def setup_mobile_services(app):
    app.config.update(
        MOBILE_TENCENT_MAP_KEY=os.environ.get("WHEELCHAIR_TENCENT_MAP_KEY", ""),
        MOBILE_SENIVERSE_KEY=os.environ.get("WHEELCHAIR_SENIVERSE_KEY", ""),
        MOBILE_WEATHER_LOCATION=os.environ.get("WHEELCHAIR_WEATHER_LOCATION", "guiyang"),
        MOBILE_ROUTE_MODE="driving" if os.environ.get("WHEELCHAIR_ROUTE_MODE") == "driving" else "walking",
    )
    app.register_blueprint(mobile)
