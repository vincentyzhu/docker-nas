import base64
import hashlib
import os
import struct
import unittest
from unittest.mock import Mock, patch

import requests

from Crypto.Cipher import AES

from relay import ConfigurationError, Settings, WeComClient, create_app, split_utf8, verify_signature


def settings() -> Settings:
    aes_key = base64.b64encode(bytes(range(32))).decode("ascii").rstrip("=")
    return Settings(
        corp_id="ww-test-corp",
        agent_id=1000002,
        app_secret="app-secret",
        callback_token="callback-token",
        encoding_aes_key=aes_key,
        owner_user_id="owner-id",
        friend_user_id="friend-id",
        owner_relay_token="o" * 32,
        friend_relay_token="f" * 32,
    )


def encrypt_callback(message: bytes, receive_id: str, encoding_aes_key: str) -> str:
    key = base64.b64decode(encoding_aes_key + "=")
    plaintext = os.urandom(16) + struct.pack(">I", len(message)) + message + receive_id.encode()
    padding = 32 - len(plaintext) % 32
    plaintext += bytes([padding]) * padding
    encrypted = AES.new(key, AES.MODE_CBC, key[:16]).encrypt(plaintext)
    return base64.b64encode(encrypted).decode("ascii")


class SplitTests(unittest.TestCase):
    def test_short_message_is_unchanged(self):
        self.assertEqual(split_utf8("测试", 2048), ["测试"])

    def test_long_chinese_message_stays_within_byte_limit(self):
        parts = split_utf8("通知内容\n" * 500, 2048)
        self.assertGreater(len(parts), 1)
        self.assertTrue(all(len(part.encode("utf-8")) <= 2048 for part in parts))
        self.assertTrue(parts[0].startswith("[1/"))


class SignatureTests(unittest.TestCase):
    def test_signature(self):
        expected = hashlib.sha1("".join(sorted(("t", "1", "n", "e"))).encode()).hexdigest()
        self.assertTrue(verify_signature("t", "1", "n", "e", expected))
        self.assertFalse(verify_signature("t", "1", "n", "e", "bad"))
        self.assertFalse(verify_signature("t", "1", "n", "e", "无效签名"))


class SettingsTests(unittest.TestCase):
    def test_startup_only_requires_owner_and_does_not_enable_friend_route(self):
        with patch.dict(
            os.environ,
            {
                "WECOM_CORP_ID": "ww-test-corp",
                "WECOM_AGENT_ID": "1000002",
                "WECOM_APP_SECRET": "test-secret",
                "WECOM_CALLBACK_TOKEN": "test-callback",
                "WECOM_ENCODING_AES_KEY": settings().encoding_aes_key,
                "WECOM_OWNER_USER_ID": "owner-id",
                "OWNER_RELAY_TOKEN": "o" * 32,
            },
            clear=True,
        ):
            fake_client = Mock()
            fake_client.send_text.return_value = 1
            http = create_app(client=fake_client).test_client()
            self.assertEqual(http.get("/healthz").status_code, 200)
            headers = {"Authorization": "Bearer " + "o" * 32}
            self.assertEqual(http.post("/notify/friend", headers=headers).status_code, 404)
            self.assertEqual(
                http.post("/notify/owner", headers=headers, json={"content": "通知"}).status_code,
                200,
            )
            fake_client.send_text.assert_called_once_with("owner-id", "通知")

            os.environ["WECOM_FRIEND_USER_ID"] = "friend-id"
            with self.assertRaisesRegex(ConfigurationError, "必须同时设置"):
                Settings.from_env()


class FakeResponse:
    def __init__(self, data):
        self.data = data

    def raise_for_status(self):
        return None

    def json(self):
        return self.data


class FakeSession:
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = []

    def request(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        return FakeResponse(self.responses.pop(0))


class WeComClientTests(unittest.TestCase):
    def test_upstream_failure_omits_credentials(self):
        session = Mock()
        session.request.side_effect = requests.HTTPError(
            "https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpsecret=app-secret"
        )
        client = WeComClient(settings(), session)
        with patch("relay.time.sleep"):
            with self.assertRaisesRegex(RuntimeError, r"^企业微信 HTTP 请求失败 \(HTTPError\)$"):
                client.get_token()

    def test_send_uses_target_user_and_cached_token(self):
        session = FakeSession(
            [
                {"errcode": 0, "access_token": "token-1", "expires_in": 7200},
                {"errcode": 0, "errmsg": "ok"},
                {"errcode": 0, "errmsg": "ok"},
            ]
        )
        client = WeComClient(settings(), session)
        client.send_text("owner-id", "第一条")
        client.send_text("owner-id", "第二条")

        self.assertEqual(len(session.calls), 3)
        self.assertEqual(session.calls[1][2]["params"]["access_token"], "token-1")
        self.assertEqual(session.calls[1][2]["json"]["touser"], "owner-id")
        self.assertEqual(session.calls[2][2]["params"]["access_token"], "token-1")

    def test_expired_token_is_refreshed_once(self):
        session = FakeSession(
            [
                {"errcode": 0, "access_token": "token-1", "expires_in": 7200},
                {"errcode": 42001, "errmsg": "access_token expired"},
                {"errcode": 0, "access_token": "token-2", "expires_in": 7200},
                {"errcode": 0, "errmsg": "ok"},
            ]
        )
        client = WeComClient(settings(), session)
        client.send_text("friend-id", "通知")

        self.assertEqual(len(session.calls), 4)
        self.assertEqual(session.calls[-1][2]["params"]["access_token"], "token-2")


class AppTests(unittest.TestCase):
    def setUp(self):
        self.settings = settings()
        self.client_mock = Mock()
        self.client_mock.send_text.return_value = 1
        self.app = create_app(self.settings, self.client_mock)
        self.http = self.app.test_client()

    def test_owner_route_uses_fixed_owner_user(self):
        response = self.http.post(
            "/notify/owner",
            headers={"Authorization": "Bearer " + "o" * 32},
            json={"title": "WUD", "content": "镜像有更新"},
        )
        self.assertEqual(response.status_code, 200)
        self.client_mock.send_text.assert_called_once_with(
            "owner-id", "WUD\n镜像有更新"
        )

    def test_friend_route_uses_fixed_friend_user(self):
        response = self.http.post(
            "/notify/friend",
            headers={"Authorization": "Bearer " + "f" * 32},
            json={"content": "Canventory 通知"},
        )
        self.assertEqual(response.status_code, 200)
        self.client_mock.send_text.assert_called_once_with(
            "friend-id", "Canventory 通知"
        )

    def test_wrong_token_is_rejected(self):
        response = self.http.post(
            "/notify/owner",
            headers={"Authorization": "Bearer wrong"},
            json={"content": "不会发送"},
        )
        self.assertEqual(response.status_code, 401)
        self.client_mock.send_text.assert_not_called()

    def test_non_ascii_token_is_rejected(self):
        response = self.http.post(
            "/notify/owner",
            headers={"Authorization": "Bearer é"},
            json={"content": "不会发送"},
        )
        self.assertEqual(response.status_code, 401)
        self.client_mock.send_text.assert_not_called()

    def test_callback_verification(self):
        timestamp = "1700000000"
        nonce = "nonce"
        echo = b"verified-echo"
        encrypted = encrypt_callback(
            echo, self.settings.corp_id, self.settings.encoding_aes_key
        )
        signature = hashlib.sha1(
            "".join(
                sorted(
                    (
                        self.settings.callback_token,
                        timestamp,
                        nonce,
                        encrypted,
                    )
                )
            ).encode()
        ).hexdigest()
        response = self.http.get(
            "/wecom/callback",
            query_string={
                "msg_signature": signature,
                "timestamp": timestamp,
                "nonce": nonce,
                "echostr": encrypted,
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, echo)


if __name__ == "__main__":
    unittest.main()
