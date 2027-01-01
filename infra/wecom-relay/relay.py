import base64
import hashlib
import hmac
import logging
import os
import re
import struct
import threading
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from typing import Any

import requests
from Crypto.Cipher import AES
from flask import Flask, Response, jsonify, request


LOG = logging.getLogger("wecom-relay")
logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
# 企业微信把应用 Secret 和 access_token 放在 API 请求的查询参数中。
logging.getLogger("urllib3.connectionpool").setLevel(logging.WARNING)


class ConfigurationError(RuntimeError):
    pass


class WeComError(RuntimeError):
    def __init__(self, errcode: int, errmsg: str):
        super().__init__(f"企业微信返回 {errcode}: {errmsg}")
        self.errcode = errcode
        self.errmsg = errmsg


@dataclass(frozen=True)
class Settings:
    corp_id: str
    agent_id: int
    app_secret: str
    callback_token: str
    encoding_aes_key: str
    owner_user_id: str
    friend_user_id: str
    owner_relay_token: str
    friend_relay_token: str
    api_base: str = "https://qyapi.weixin.qq.com"
    http_timeout_seconds: float = 10.0
    retry_attempts: int = 3
    retry_delay_seconds: float = 1.0
    max_request_bytes: int = 65536
    max_message_bytes: int = 2048

    @classmethod
    def from_env(cls) -> "Settings":
        def required(name: str) -> str:
            value = os.getenv(name, "").strip()
            if not value:
                raise ConfigurationError(f"缺少环境变量 {name}")
            return value

        try:
            settings = cls(
                corp_id=required("WECOM_CORP_ID"),
                agent_id=int(required("WECOM_AGENT_ID")),
                app_secret=required("WECOM_APP_SECRET"),
                callback_token=required("WECOM_CALLBACK_TOKEN"),
                encoding_aes_key=required("WECOM_ENCODING_AES_KEY"),
                owner_user_id=required("WECOM_OWNER_USER_ID"),
                friend_user_id=os.getenv("WECOM_FRIEND_USER_ID", "").strip(),
                owner_relay_token=required("OWNER_RELAY_TOKEN"),
                friend_relay_token=os.getenv("FRIEND_RELAY_TOKEN", "").strip(),
                api_base=os.getenv(
                    "WECOM_API_BASE", "https://qyapi.weixin.qq.com"
                ).rstrip("/"),
                http_timeout_seconds=float(
                    os.getenv("WECOM_HTTP_TIMEOUT_SECONDS", "10")
                ),
                retry_attempts=int(os.getenv("WECOM_RETRY_ATTEMPTS", "3")),
                retry_delay_seconds=float(
                    os.getenv("WECOM_RETRY_DELAY_SECONDS", "1")
                ),
                max_request_bytes=int(os.getenv("MAX_REQUEST_BYTES", "65536")),
                max_message_bytes=int(os.getenv("MAX_MESSAGE_BYTES", "2048")),
            )
        except ValueError as exc:
            raise ConfigurationError(f"环境变量数值格式错误: {exc}") from exc

        if len(settings.encoding_aes_key) != 43:
            raise ConfigurationError("WECOM_ENCODING_AES_KEY 必须为 43 个字符")
        if not re.fullmatch(r"[A-Za-z0-9]{43}", settings.encoding_aes_key):
            raise ConfigurationError(
                "WECOM_ENCODING_AES_KEY 只能包含英文字母和数字，不能包含 +、/ 或 ="
            )
        try:
            aes_key = base64.b64decode(settings.encoding_aes_key + "=", validate=True)
        except ValueError as exc:
            raise ConfigurationError("WECOM_ENCODING_AES_KEY 不是有效的 Base64") from exc
        if len(aes_key) != 32:
            raise ConfigurationError("WECOM_ENCODING_AES_KEY 解码后必须为 32 字节")
        if len(settings.owner_relay_token) < 32:
            raise ConfigurationError("OWNER_RELAY_TOKEN 不能少于 32 个字符")
        if bool(settings.friend_user_id) != bool(settings.friend_relay_token):
            raise ConfigurationError("WECOM_FRIEND_USER_ID 与 FRIEND_RELAY_TOKEN 必须同时设置")
        if settings.friend_relay_token:
            if len(settings.friend_relay_token) < 32:
                raise ConfigurationError("FRIEND_RELAY_TOKEN 不能少于 32 个字符")
            if settings.owner_relay_token == settings.friend_relay_token:
                raise ConfigurationError("OWNER_RELAY_TOKEN 与 FRIEND_RELAY_TOKEN 不能相同")
        if settings.max_message_bytes > 2048 or settings.max_message_bytes < 256:
            raise ConfigurationError("MAX_MESSAGE_BYTES 必须在 256 到 2048 之间")
        if settings.max_request_bytes < 1024:
            raise ConfigurationError("MAX_REQUEST_BYTES 不能小于 1024")
        if settings.retry_attempts < 1:
            raise ConfigurationError("WECOM_RETRY_ATTEMPTS 不能小于 1")
        return settings


def verify_signature(token: str, timestamp: str, nonce: str, encrypted: str, signature: str) -> bool:
    digest = hashlib.sha1(
        "".join(sorted((token, timestamp, nonce, encrypted))).encode("utf-8")
    ).hexdigest()
    return hmac.compare_digest(digest.encode("ascii"), signature.encode("utf-8"))


def decrypt_wecom(encrypted: str, encoding_aes_key: str, expected_receive_id: str) -> bytes:
    encrypted = encrypted.replace(" ", "+")
    aes_key = base64.b64decode(encoding_aes_key + "=", validate=True)
    ciphertext = base64.b64decode(encrypted, validate=True)
    plaintext = AES.new(aes_key, AES.MODE_CBC, aes_key[:16]).decrypt(ciphertext)
    if not plaintext:
        raise ValueError("回调密文为空")

    padding = plaintext[-1]
    if padding < 1 or padding > 32 or plaintext[-padding:] != bytes([padding]) * padding:
        raise ValueError("回调密文填充无效")
    plaintext = plaintext[:-padding]
    if len(plaintext) < 20:
        raise ValueError("回调密文长度无效")

    message_length = struct.unpack(">I", plaintext[16:20])[0]
    message_end = 20 + message_length
    if message_end > len(plaintext):
        raise ValueError("回调消息长度无效")
    message = plaintext[20:message_end]
    receive_id = plaintext[message_end:].decode("utf-8")
    if receive_id != expected_receive_id:
        raise ValueError("回调 ReceiveId 与企业 ID 不匹配")
    return message


def split_utf8(text: str, byte_limit: int) -> list[str]:
    if len(text.encode("utf-8")) <= byte_limit:
        return [text]

    # 为“[序号/总数]”前缀预留空间。请求体上限确保分片数量远小于四位数。
    content_limit = byte_limit - 16
    parts: list[str] = []
    remaining = text
    while remaining:
        encoded = remaining.encode("utf-8")
        if len(encoded) <= content_limit:
            parts.append(remaining)
            break

        candidate = encoded[:content_limit].decode("utf-8", errors="ignore")
        newline_at = candidate.rfind("\n")
        if newline_at >= len(candidate) // 2:
            candidate = candidate[: newline_at + 1]
        if not candidate:
            raise ValueError("无法按 UTF-8 字节拆分消息")
        parts.append(candidate.rstrip("\n"))
        remaining = remaining[len(candidate) :].lstrip("\n")

    total = len(parts)
    result = [f"[{index}/{total}]\n{part}" for index, part in enumerate(parts, start=1)]
    if any(len(part.encode("utf-8")) > byte_limit for part in result):
        raise ValueError("拆分后的消息仍超过企业微信限制")
    return result


class WeComClient:
    TOKEN_SKEW_SECONDS = 300
    TOKEN_ERROR_CODES = {40014, 42001}

    def __init__(self, settings: Settings, session: requests.Session | None = None):
        self.settings = settings
        self.session = session or requests.Session()
        self._token = ""
        self._token_expires_at = 0.0
        self._token_lock = threading.Lock()

    def _request_json(self, method: str, url: str, **kwargs: Any) -> dict[str, Any]:
        last_error: Exception | None = None
        for attempt in range(1, self.settings.retry_attempts + 1):
            try:
                response = self.session.request(
                    method,
                    url,
                    timeout=self.settings.http_timeout_seconds,
                    **kwargs,
                )
                response.raise_for_status()
                data = response.json()
                if not isinstance(data, dict):
                    raise ValueError("企业微信响应不是 JSON 对象")
                return data
            except (requests.RequestException, ValueError) as exc:
                last_error = exc
                if attempt == self.settings.retry_attempts:
                    break
                time.sleep(self.settings.retry_delay_seconds * attempt)
        # requests 的异常原文可能包含带鉴权参数的完整 URL。
        error_type = type(last_error).__name__
        raise RuntimeError(f"企业微信 HTTP 请求失败 ({error_type})") from None

    def get_token(self, force_refresh: bool = False) -> str:
        with self._token_lock:
            if not force_refresh and self._token and time.monotonic() < self._token_expires_at:
                return self._token
            data = self._request_json(
                "GET",
                f"{self.settings.api_base}/cgi-bin/gettoken",
                params={
                    "corpid": self.settings.corp_id,
                    "corpsecret": self.settings.app_secret,
                },
            )
            errcode = int(data.get("errcode", -1))
            if errcode != 0:
                raise WeComError(errcode, str(data.get("errmsg", "unknown error")))
            token = str(data.get("access_token", ""))
            expires_in = int(data.get("expires_in", 7200))
            if not token:
                raise RuntimeError("企业微信响应缺少 access_token")
            self._token = token
            self._token_expires_at = time.monotonic() + max(
                1, expires_in - self.TOKEN_SKEW_SECONDS
            )
            return token

    def _send_one(self, user_id: str, content: str) -> dict[str, Any]:
        token = self.get_token()
        payload = {
            "touser": user_id,
            "msgtype": "text",
            "agentid": self.settings.agent_id,
            "text": {"content": content},
            "safe": 0,
        }
        data = self._request_json(
            "POST",
            f"{self.settings.api_base}/cgi-bin/message/send",
            params={"access_token": token},
            json=payload,
        )
        errcode = int(data.get("errcode", -1))
        if errcode in self.TOKEN_ERROR_CODES:
            token = self.get_token(force_refresh=True)
            data = self._request_json(
                "POST",
                f"{self.settings.api_base}/cgi-bin/message/send",
                params={"access_token": token},
                json=payload,
            )
            errcode = int(data.get("errcode", -1))
        if errcode != 0:
            raise WeComError(errcode, str(data.get("errmsg", "unknown error")))
        invalid_users = data.get("invaliduser")
        if invalid_users not in (None, "", []):
            raise WeComError(60021, f"无效或不可见的接收人: {invalid_users}")
        return data

    def send_text(self, user_id: str, content: str) -> int:
        parts = split_utf8(content, self.settings.max_message_bytes)
        for part in parts:
            self._send_one(user_id, part)
        return len(parts)


def _message_from_payload(payload: dict[str, Any]) -> str:
    title = str(payload.get("title", "")).strip()
    body_value = payload.get("content", payload.get("message", payload.get("body", "")))
    body = str(body_value).strip()
    url = str(payload.get("url", "")).strip()

    sections = [section for section in (title, body) if section]
    if url:
        sections.append(url)
    return "\n".join(sections)


def create_app(settings: Settings | None = None, client: WeComClient | None = None) -> Flask:
    settings = settings or Settings.from_env()
    client = client or WeComClient(settings)
    flask_app = Flask(__name__)
    flask_app.config["MAX_CONTENT_LENGTH"] = settings.max_request_bytes

    routes = {
        "owner": (settings.owner_relay_token, settings.owner_user_id),
    }
    if settings.friend_user_id and settings.friend_relay_token:
        routes["friend"] = (settings.friend_relay_token, settings.friend_user_id)

    @flask_app.get("/healthz")
    def healthz():
        return jsonify(status="ok")

    @flask_app.route("/wecom/callback", methods=["GET", "POST"])
    def callback():
        timestamp = request.args.get("timestamp", "")
        nonce = request.args.get("nonce", "")
        signature = request.args.get("msg_signature", "")

        try:
            if request.method == "GET":
                encrypted = request.args.get("echostr", "").replace(" ", "+")
                if not all((timestamp, nonce, signature, encrypted)):
                    return Response("missing callback parameters", status=400)
                if not verify_signature(
                    settings.callback_token, timestamp, nonce, encrypted, signature
                ):
                    return Response("invalid signature", status=403)
                echo = decrypt_wecom(
                    encrypted, settings.encoding_aes_key, settings.corp_id
                )
                return Response(echo, status=200, content_type="text/plain; charset=utf-8")

            root = ET.fromstring(request.get_data(cache=False))
            encrypted = root.findtext("Encrypt", default="").replace(" ", "+")
            if not all((timestamp, nonce, signature, encrypted)):
                return Response("missing callback parameters", status=400)
            if not verify_signature(
                settings.callback_token, timestamp, nonce, encrypted, signature
            ):
                return Response("invalid signature", status=403)
            decrypt_wecom(encrypted, settings.encoding_aes_key, settings.corp_id)
            return Response("success", status=200, content_type="text/plain")
        except (ValueError, ET.ParseError) as exc:
            LOG.warning("拒绝无效的企业微信回调: %s", exc)
            return Response("invalid callback", status=400)

    @flask_app.post("/notify/<route_name>")
    def notify(route_name: str):
        route = routes.get(route_name)
        if route is None:
            return jsonify(error="not_found"), 404
        expected_token, user_id = route
        authorization = request.headers.get("Authorization", "")
        supplied_token = authorization[7:] if authorization.startswith("Bearer ") else ""
        if not supplied_token or not hmac.compare_digest(
            supplied_token.encode("utf-8"), expected_token.encode("utf-8")
        ):
            return jsonify(error="unauthorized"), 401
        if not request.is_json:
            return jsonify(error="content_type_must_be_application_json"), 415
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return jsonify(error="invalid_json"), 400
        message = _message_from_payload(payload)
        if not message:
            return jsonify(error="message_is_empty"), 400

        try:
            part_count = client.send_text(user_id, message)
        except WeComError as exc:
            LOG.error("发送失败 route=%s errcode=%s errmsg=%s", route_name, exc.errcode, exc.errmsg)
            return jsonify(error="wecom_error", errcode=exc.errcode, errmsg=exc.errmsg), 502
        except RuntimeError as exc:
            LOG.error("发送失败 route=%s error=%s", route_name, exc)
            return jsonify(error="upstream_error"), 502

        LOG.info(
            "发送成功 route=%s bytes=%s parts=%s",
            route_name,
            len(message.encode("utf-8")),
            part_count,
        )
        return jsonify(status="ok", route=route_name, parts=part_count)

    @flask_app.errorhandler(413)
    def request_too_large(_error):
        return jsonify(error="request_too_large"), 413

    return flask_app
