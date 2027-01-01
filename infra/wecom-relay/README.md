# 企业微信自建应用通知中继

在具有固定公网出口 IP 的云服务器上运行通知中继。通知源调用中继，中继通过企业微信自建应用向指定成员发送文字消息。收件人关注企业的微信插件（微工作台）并开启消息接收后，可以在普通微信里查看通知。

实际部署的运维记录和历史部署包放在本地 `local/` 目录，由 Git 忽略。

- `/notify/owner` 固定发送给管理员本人。
- `/notify/friend` 可选，启用后固定发送给朋友。
- `/wecom/callback` 用于企业微信“接收消息服务器 URL”验证。
- `/healthz` 仅用于健康检查。

中继根据请求路径和调用密钥选择固定的企业微信 UserID。企业微信应用 Secret、回调 Token 和 EncodingAESKey 保存在云服务器的 `.env` 中。通知源只需要自己的调用密钥。

## 创建企业微信自建应用

1. 用管理员身份登录[企业微信管理后台](https://work.weixin.qq.com/wework_admin/frame#apps)，进入「应用管理 → 自建 → 创建应用」。首轮可命名为「服务通知」，可见范围选自己。
2. 在「我的企业 → 企业信息」查看企业 ID，在应用详情查看 AgentId 和 Secret，在通讯录查看自己的成员账号（UserID）。
3. 在应用「接收消息 → 设置 API 接收」页面生成 Token 和 EncodingAESKey。等公网回调可以访问后，再填 URL 并保存。

## 云服务器配置

在服务器上的中继目录内创建 `.env`。

```bash
umask 077
cp -n .env.example .env
chmod 600 .env
vim .env
```

填写企业 ID、AgentId、应用 Secret、回调 Token、EncodingAESKey 和自己的 UserID。运行以下命令生成 `OWNER_RELAY_TOKEN`。

```bash
openssl rand -hex 32
```

首轮可将 `WECOM_FRIEND_USER_ID` 和 `FRIEND_RELAY_TOKEN` 都留空。启用朋友通道时，将对方加入应用可见范围，再填写成员账号和单独生成的调用密钥。

不要将 `.env`、应用 Secret、回调 Token 或 EncodingAESKey 提交到 Git。

## 启动

默认使用 `ghcr.io/vincentyzhu/wecom-relay:1.0.0`。服务器只需 `docker-compose.yml` 和配置好的 `.env`。

```bash
docker compose config --quiet
docker compose pull
docker compose up -d
docker compose ps
curl http://127.0.0.1:9080/healthz
```

Compose 默认将中继映射到服务器回环地址 `127.0.0.1:9080`。公网入口使用 Nginx 的 443 端口。

需要从源码构建时，在完整项目目录中执行以下命令，本地镜像使用 `wecom-relay:local`。

```bash
docker compose -f docker-compose.yml -f compose.build.yaml up -d --build
```

## Nginx

将 `nginx-site.example.conf` 的示例域名换为实际域名，并确认 DNS 指向目标入口、证书覆盖该域名。模板中的回环上游适用于宿主机或 host 网络容器里的 Nginx。其他容器网络需使用 Nginx 可访问的上游地址。

备份现有配置，将模板的 TLS 站点合并到现有配置。若设置了 HTTP 跳转域名白名单，同时加入新域名。以名为 `nginx` 的容器为例，先验证再平滑加载。

```bash
docker exec nginx nginx -t
docker exec nginx nginx -s reload
```

将下列 URL 中的 `wecom-relay.example.com` 换为部署域名，验证公网入口。

```bash
curl --fail-with-body https://wecom-relay.example.com/healthz
```

## 企业微信回调配置

在自建应用「接收消息 → 设置 API 接收」中填写以下信息并保存。

- URL：`https://wecom-relay.example.com/wecom/callback`，换成实际域名。
- Token：与 `.env` 的 `WECOM_CALLBACK_TOKEN` 完全一致
- EncodingAESKey：与 `.env` 的 `WECOM_ENCODING_AES_KEY` 完全一致

在应用的「企业可信 IP」配置中填写中继调用企业微信 API 时使用的公网出口 IP。若后台要求配置可信域名或验证域名归属，按页面提示完成。如需放置校验文件，在对应的 Nginx 站点配置该文件的指定路径，并先验证公网可读性。遇到备案主体校验时，使用企业微信后台认可的域名。[腾讯云企业微信配置说明](https://cloud.tencent.com/document/product/1759/119175)

## 测试定向通知

先用无业务数据的短消息验证本人通道。将下面的域名替换为部署域名，并在调用端设置 `OWNER_RELAY_TOKEN` 环境变量。

```bash
curl --fail-with-body https://wecom-relay.example.com/notify/owner \
  -H "Authorization: Bearer ${OWNER_RELAY_TOKEN}" \
  -H "Content-Type: application/json" \
  --data '{"title":"中继测试","content":"这条消息只发送给管理员。"}'
```

调用成功后，确认企业微信应用消息到达，并在普通微信的企业微信插件内查看同一条消息。检查微信插件的「接收企业消息」开关，以及企业微信 App 的「仅在企业微信中接收消息」设置。[企业微信帮助中心](https://open.work.weixin.qq.com/help2/pc/18121)

如果已启用朋友通道，可用相同方式验证。

```bash
curl --fail-with-body https://wecom-relay.example.com/notify/friend \
  -H "Authorization: Bearer ${FRIEND_RELAY_TOKEN}" \
  -H "Content-Type: application/json" \
  --data '{"title":"Canventory 测试","content":"这条消息只发送给朋友。"}'
```

实际使用时请通过环境变量引用密钥，不要把真实密钥直接写进脚本或命令历史。

## 请求格式

通知源需支持发送自定义 JSON 和设置 `Authorization: Bearer …` 请求头。若源程序只支持企业微信群机器人地址，需要在源程序里增加中继通知渠道或使用适配器。本人验收通过后，可先接入一个通知源验证，再逐项迁移。

中继请求体为 JSON，支持以下字段：

- `title`：可选标题。
- `content`：正文；也兼容字段名 `message` 或 `body`。
- `url`：可选链接，作为独立一行附加到正文末尾。

消息使用企业微信 `text` 类型发送，以兼容微信插件。超长内容按 UTF-8 字节安全拆分。

## 测试

```bash
python -m unittest discover -s tests -v
```

## 镜像与版本

当前版本为 `1.0.0`，镜像为 [ghcr.io/vincentyzhu/wecom-relay:1.0.0](https://github.com/users/vincentyzhu/packages/container/package/wecom-relay)，支持 `linux/amd64` 和 `linux/arm64`。

更新 `VERSION`、Compose 和文档中的版本号后，推送组件标签 `wecom-relay-v1.0.0`。测试通过后自动发布 `1.0.0`、`1.0`、`latest` 和 `sha-<短提交号>`。普通主分支构建只更新提交标签。
