# OpenReader

OpenReader 支持在手机和电脑浏览器阅读 TXT、EPUB 等本地书籍，并同步书架、书签和阅读进度。模板默认使用官方镜像 `ghcr.io/changshengyu/openreader:485eead`，支持 amd64 和 arm64。

## 部署

将本目录复制到部署位置，复制 `.env.example` 为 `.env` 后按需调整。

```bash
cp .env.example .env
vim .env
docker compose config --quiet
docker compose up -d
docker compose ps
```

默认从部署主机访问 `http://127.0.0.1:8080`。首个注册用户成为管理员。注册后可在「书架设置 → 导入书籍」上传本地书籍。

- 局域网直连时，将 `OPENREADER_BIND_IP` 改为部署主机的局域网地址，再从手机访问该地址与宿主机端口。端口冲突时可修改 `OPENREADER_HOST_PORT`。
- 在同一宿主机配置 HTTPS 反代时，默认上游为 `http://127.0.0.1:8080`。请转发 `Host`、`X-Forwarded-Proto` 和 `X-Forwarded-For`，支持 `/ws/` 的 WebSocket 升级，并按需要设置上传大小限制。对外提供访问前，请在 `.env` 设置自己的注册邀请码。

## 数据与升级

备份 `data/` 和 `library/`，以保留数据库、应用签名密钥和本地书籍。整套迁移时可一同复制 `cache/` 与 `.env`。升级前先备份，再调整 `OPENREADER_IMAGE` 的镜像标签并执行 `docker compose pull` 和 `docker compose up -d`。

[官方部署与反代说明](https://github.com/changshengyu/openreader/blob/485eead/README_CN.md) · [官方镜像](https://github.com/changshengyu/openreader/pkgs/container/openreader)
