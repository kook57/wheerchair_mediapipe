"""Apply one local configuration to the independently deployed wheelchair components."""

import argparse
import base64
import binascii
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit


DEPLOY = Path(__file__).resolve().parent
ROOT = DEPLOY.parent
MINI_PROGRAM = ROOT / "apps" / "wechat-mini-program"
ACCOUNTS = ROOT / "apps" / "accounts"
STM32 = ROOT / "firmware" / "stm32_wheelchair"
JAR = ACCOUNTS / "target" / "wheelchair-assistant-0.0.1-SNAPSHOT.jar"
LOOPBACK = {"127.0.0.1", "::1", "localhost"}


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def init_config(path):
    config = json.loads((DEPLOY / "settings.example.json").read_text(encoding="utf-8"))
    config["mysql"]["password"] = secrets.token_urlsafe(24)
    config["accounts"]["jwt_key_base64"] = base64.b64encode(secrets.token_bytes(64)).decode()
    config["web"]["session_secret"] = secrets.token_urlsafe(32)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as file:
        json.dump(config, file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(f"Created {path}. Keep the local configuration private.")
    return 0


def bounded_integer(value, field, minimum, maximum):
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError(f"{field} must be an integer from {minimum} to {maximum}.")
    return value


def named_value(value, field, pattern):
    if not isinstance(value, str) or not re.fullmatch(pattern, value):
        raise ValueError(f"Invalid {field}.")
    return value


def password(value, field):
    if not isinstance(value, str) or not value or any(ord(character) < 32 for character in value):
        raise ValueError(f"Set {field} to a nonempty value without control characters.")
    return value


def database_settings(config):
    mysql = config["mysql"]
    return (
        named_value(mysql["host"], "mysql.host", r"[a-zA-Z0-9_.:-]+"),
        bounded_integer(mysql["port"], "mysql.port", 1, 65535),
        named_value(mysql["database"], "mysql.database", r"[a-zA-Z][a-zA-Z0-9_]{0,63}"),
        named_value(mysql["user"], "mysql.user", r"[a-zA-Z][a-zA-Z0-9_]{0,31}"),
        password(mysql["password"], "mysql.password"),
        named_value(mysql["ssl_mode"], "mysql.ssl_mode", r"DISABLED|PREFERRED|REQUIRED|VERIFY_CA|VERIFY_IDENTITY"),
    )


def program(executable):
    path = shutil.which(executable)
    if path is None:
        raise ValueError(f"Executable not found: {executable}. Set its path in the configuration or PATH.")
    return path


def run(command, *, env=None, cwd=ROOT, text_input=None):
    return subprocess.run(
        command, cwd=cwd, env=env, input=text_input, encoding="utf-8" if text_input is not None else None,
    ).returncode


def mysql_init(config):
    mysql = config["mysql"]
    host, port, database, user, app_password, ssl = database_settings(config)
    account_host = named_value(mysql["account_host"], "mysql.account_host", r"[a-zA-Z0-9_.:-]+")
    admin = named_value(mysql["admin_user"], "mysql.admin_user", r"[a-zA-Z][a-zA-Z0-9_]{0,31}")
    # Choose a dedicated account so rerunning setup cannot add privileges to the admin.
    if user.casefold() == admin.casefold():
        raise ValueError("mysql.user must differ from mysql.admin_user.")
    escaped_password = app_password.replace("'", "''")
    grant_database = database.replace("_", r"\_")
    sql = (
        "SET SESSION sql_mode = 'NO_BACKSLASH_ESCAPES';\n"
        f"CREATE DATABASE IF NOT EXISTS `{database}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n"
        f"CREATE USER IF NOT EXISTS '{user}'@'{account_host}' IDENTIFIED BY '{escaped_password}';\n"
        f"GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES "
        f"ON `{grant_database}`.* TO '{user}'@'{account_host}';\n"
    )
    client = program(mysql["client"])
    admin_password = os.environ.get("WHEELCHAIR_MYSQL_ADMIN_PASSWORD")
    if admin_password is None:
        admin_password = getpass.getpass(f"MySQL administrator password ({admin}): ")
    if admin_password:
        password(admin_password, "MySQL administrator password")
    option_password = admin_password.replace("\\", "\\\\").replace('"', '\\"')
    with tempfile.TemporaryDirectory(prefix="wheelchair-mysql-") as directory:
        options = Path(directory) / "client.cnf"
        fd = os.open(options, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            file.write(f'[client]\npassword="{option_password}"\n')
        return run([
            client, f"--defaults-file={options}", "--protocol=TCP", f"--host={host}", f"--port={port}",
            f"--user={admin}", f"--ssl-mode={ssl}", "--default-character-set=utf8mb4", "--binary-mode",
        ], text_input=sql)


def java_environment(accounts):
    env = os.environ.copy()
    if accounts["java_home"]:
        home = Path(accounts["java_home"]).expanduser()
        env["JAVA_HOME"] = str(home)
        env["PATH"] = str(home / "bin") + os.pathsep + env.get("PATH", "")
    return env


def accounts_build(config):
    accounts = config["accounts"]
    return run([program(accounts["maven"]), "-B", "package"], env=java_environment(accounts), cwd=ACCOUNTS)


def host_url(host):
    return f"[{host}]" if ":" in host else host


def accounts_url(config, section):
    accounts = config["accounts"]
    configured = config[section]["accounts_url"]
    host = accounts["host"]
    endpoint_host = "127.0.0.1" if host in {"0.0.0.0", "::"} else host
    url = configured.rstrip("/") if configured else f"http://{host_url(endpoint_host)}:{accounts['port']}/api"
    return checked_url(url, f"{section}.accounts_url")


def checked_url(url, field):
    url = url.rstrip("/")
    parsed = urlsplit(url)
    if (parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username is not None
            or parsed.query or parsed.fragment):
        raise ValueError(f"{field} must be an HTTP(S) base URL without credentials or a query.")
    return url


def accounts_start(config):
    if not JAR.is_file():
        raise ValueError("Build the account service with accounts-build first.")
    accounts = config["accounts"]
    host, port, database, user, app_password, ssl = database_settings(config)
    key = accounts["jwt_key_base64"]
    try:
        if len(base64.b64decode(key, validate=True)) < 64:
            raise ValueError
    except (binascii.Error, ValueError) as error:
        raise ValueError("accounts.jwt_key_base64 needs at least 64 random bytes encoded as Base64.") from error
    if accounts["preview_demo"] and accounts["host"] not in LOOPBACK:
        raise ValueError("The preview demo account can only be enabled on a loopback listener.")
    address = accounts["host"]
    account_port = bounded_integer(accounts["port"], "accounts.port", 1, 65535)
    lifetime = bounded_integer(accounts["jwt_lifetime_ms"], "accounts.jwt_lifetime_ms", 1, 2_147_483_647)
    wechat_secret = accounts.get("wechat_app_secret", "").strip()
    wechat_app_id = ""
    if wechat_secret:
        wechat_app_id = named_value(config["mini_program"]["app_id"], "mini_program.app_id", r"wx[a-fA-F0-9]{16}")
    env = java_environment(accounts)
    env.update(
        SERVER_ADDRESS=address, SERVER_PORT=str(account_port),
        SPRING_DATASOURCE_URL=f"jdbc:mysql://{host_url(host)}:{port}/{database}"
        f"?sslMode={ssl}&serverTimezone=UTC&characterEncoding=UTF-8&allowPublicKeyRetrieval=true",
        SPRING_DATASOURCE_USERNAME=user, SPRING_DATASOURCE_PASSWORD=app_password,
        JWT_SECRET=key, JWT_EXPIRATION=str(lifetime),
        PREVIEW_DEMO_ENABLED=str(accounts["preview_demo"]).lower(),
        WECHAT_APP_ID=wechat_app_id, WECHAT_APP_SECRET=wechat_secret,
    )
    java = shutil.which("java", path=env.get("PATH"))
    if java is None:
        raise ValueError("Java not found. Set accounts.java_home or update PATH.")
    return run([java, "-jar", str(JAR)], env=env, cwd=ACCOUNTS)


def flask_start(config, *, device=False):
    section = "device" if device else "web"
    profile = config[section]
    port = bounded_integer(profile["port"], f"{section}.port", 1, 65535)
    args = [sys.executable, str(ROOT / "src" / "server.py"), "--host", profile["host"], "--port", str(port)]
    if device:
        serial_port = config["hardware"]["serial_port"]
        if serial_port:
            if config["hardware"]["serial_protocol"] != "wheelchair":
                raise ValueError("The device HTTP service requires the wheelchair serial protocol.")
            args += ["--serial-port", serial_port]
        if profile["allowed_client_ip"]:
            args += ["--client-ip", profile["allowed_client_ip"]]
    env = os.environ.copy()
    env.update(
        WHEELCHAIR_ACCOUNTS_URL=accounts_url(config, "web"),
        WHEELCHAIR_WEB_SECRET=password(config["web"]["session_secret"], "web.session_secret"),
    )
    if not device:
        mobile = config.get("mobile_services", {})
        env.update(
            WHEELCHAIR_TENCENT_MAP_KEY=mobile.get("tencent_map_key", "").strip(),
            WHEELCHAIR_SENIVERSE_KEY=mobile.get("seniverse_key", "").strip(),
            WHEELCHAIR_WEATHER_LOCATION=mobile.get("weather_location", "guiyang").strip() or "guiyang",
            WHEELCHAIR_ROUTE_MODE=named_value(mobile.get("route_mode", "walking"),
                                             "mobile_services.route_mode", r"walking|driving"),
        )
    return run(args, env=env)


def vision_start(config):
    vision = config["vision"]
    hardware = config["hardware"]
    args = [sys.executable, str(ROOT / "src" / "interaction" / "hand_eye_preview.py")]
    if vision["video"]:
        args += ["--video", vision["video"]]
    elif hardware["serial_port"]:
        args += ["--serial-port", hardware["serial_port"], "--firmware", hardware["serial_protocol"]]
    else:
        args += ["--simulate"]
    if vision["gesture_model"]:
        args += ["--gesture-model", vision["gesture_model"]]
    camera = bounded_integer(vision.get("camera_index", 0), "vision.camera_index", 0, 255)
    args += ["--camera-index", str(camera)]
    return run(args)


def mini_program_config(config):
    settings = config["mini_program"]
    url = accounts_url(config, "mini_program")
    app_id = named_value(settings["app_id"], "mini_program.app_id", r"touristappid|wx[a-fA-F0-9]{16}")
    preview_demo = config["accounts"]["preview_demo"] and urlsplit(url).hostname in LOOPBACK
    wechat_login = settings.get("wechat_login", False)
    if wechat_login and app_id == "touristappid":
        raise ValueError("WeChat login needs a registered mini_program.app_id.")
    web = config["web"]
    web_host = "127.0.0.1" if web["host"] in {"0.0.0.0", "::"} else web["host"]
    services = settings.get("services_url") or f"http://{host_url(web_host)}:{web['port']}"
    device = settings.get("device_url", "")
    runtime = {
        "accountsUrl": url, "previewDemo": preview_demo, "wechatLogin": wechat_login,
        "servicesUrl": checked_url(services, "mini_program.services_url"),
        "deviceUrl": checked_url(device, "mini_program.device_url") if device else "",
        "mapApi": settings.get("map_api", False), "weatherApi": settings.get("weather_api", False),
        "phoneLocation": settings.get("phone_location", False),
    }
    (MINI_PROGRAM / "runtime.config.js").write_text(
        "module.exports = " + json.dumps(runtime) + ";\n", encoding="utf-8",
    )
    write_json(MINI_PROGRAM / "project.config.json", {
        "appid": app_id, "projectname": "wheelchair-assistant", "compileType": "miniprogram",
        "miniprogramRoot": "./",
        "setting": {"urlCheck": not settings["devtools_skip_url_check"], "es6": True, "postcss": True},
    })
    print(f"Import this directory in WeChat DevTools: {MINI_PROGRAM}")
    return 0


def stm32_build(config):
    stm32 = config["hardware"]["stm32"]
    environment = named_value(stm32["environment"], "hardware.stm32.environment",
                              r"stm32f103c8_(?:bench|motor_fixture)")
    reference = bounded_integer(stm32["adc_reference_mv"], "hardware.stm32.adc_reference_mv", 2400, 3600)
    divider = bounded_integer(stm32["battery_divider"], "hardware.stm32.battery_divider", 1, 30)
    left = stm32["left_polarity"]
    right = stm32["right_polarity"]
    if type(left) is not int or type(right) is not int or left not in {-1, 1} or right not in {-1, 1}:
        raise ValueError("STM32 motor polarity must be 1 or -1.")
    outputs = int(environment == "stm32f103c8_motor_fixture")
    env = os.environ.copy()
    env["PLATFORMIO_BUILD_FLAGS"] = " ".join([
        "-Wall", "-Wextra", f"-DWHEELCHAIR_ENABLE_OUTPUTS={outputs}",
        f"-DWHEELCHAIR_ADC_REFERENCE_MV={reference}U", f"-DWHEELCHAIR_BATTERY_DIVIDER={divider}U",
        f"-DWHEELCHAIR_LEFT_POLARITY={left}", f"-DWHEELCHAIR_RIGHT_POLARITY={right}",
    ])
    return run([program(stm32["platformio"]), "run", "--environment", environment], env=env, cwd=STM32)


COMMANDS = {
    "mysql-init": mysql_init,
    "accounts-build": accounts_build,
    "accounts": accounts_start,
    "web": flask_start,
    "device": lambda config: flask_start(config, device=True),
    "vision": vision_start,
    "mini-program": mini_program_config,
    "stm32": stm32_build,
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=DEPLOY / "settings.local.json")
    parser.add_argument("command", choices=["init", *COMMANDS])
    args = parser.parse_args()
    try:
        if args.command == "init":
            return init_config(args.config)
        settings = json.loads(args.config.read_text(encoding="utf-8-sig"))
        return COMMANDS[args.command](settings)
    except KeyboardInterrupt:
        return 130
    except FileNotFoundError as error:
        parser.error(f"{error}. Initialize a local configuration with the init command.")
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    raise SystemExit(main())
