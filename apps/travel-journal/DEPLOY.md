# 行旅记 V1.4.1 · Docker Compose 部署

适用于单台 Linux 主机、Docker Compose v2、宿主机 Nginx 和独立 HTTPS 域名。使用 Node.js 24 与 SQLite，应用只运行一个实例。浏览器直接打开高德、百度的地图链接，无需配置地图 Key。应用运行时不依赖外部 CDN。

## 1. 准备

默认使用 `ghcr.io/vincentyzhu/travel-journal:1.4.1`。在仓库的 `apps/travel-journal/` 中操作，或只复制 `compose.yaml` 和 `env.example` 到目标目录。确认目标主机、域名、证书，在主机上用 `ss -lnt` 检查实际监听。选择已核准且空闲的端口，勿复用暂时关停服务的端口。

在项目目录或发布包解压目录执行以下命令。已有 .env 时先核对并保留原配置。

```sh
cp -n env.example .env
vim .env
docker compose config --quiet
docker compose pull
```

- PUBLIC_ORIGIN 填完整外部来源，如 `https://travel.example.com`，不带尾斜杠、路径或默认 443 端口。
- WEB_PORT 填核准的主机端口。容器内固定用 18743，宿主机只绑定回环地址。
- 数据卷和备份卷由 Compose 创建。在首次启动前检查同机是否已有名为 xinglvji 的项目或同名卷。按北京时间划分备份日期，提醒时间按手机本地时区处理。

### 可选的源码构建

在完整源码目录执行以下命令。也可用 `python package-release.py` 生成不含个人数据的 `xinglvji-v1.4.1.zip`，解压后再构建。此方式需要获取 Node.js 基础镜像，可跳过上面的 `docker compose pull`。

```sh
export COMPOSE_FILE=compose.yaml:compose.build.yaml
docker compose build journal
```

在同一 Linux 终端继续执行下文的 Compose 命令。新终端需要重新设置 `COMPOSE_FILE`，切回正式镜像时执行 `unset COMPOSE_FILE`。

## 2. 选择初始数据

**重置账号，仅导入历史行程**。在全新空卷首次启动前执行以下命令。输入文件只含已完成的行程对象数组，不含用户表、登录信息、草稿和操作历史。勿将此文件存入发布目录。服务生成新的 admin 和随机初始密码。已有站点升级时不得重复初始化。

```shell
docker compose run --rm -T --no-deps journal node initialize.cjs < /private/path/trips.private.json
docker compose up -d
docker compose exec -T journal cat /app/data/首次登录.txt
```

**保留原账号和行程**。先停止写入，在原网站使用管理员头像 → 操作日志与备份 → 立即备份。核对最近文件名，从本机 data/backups 私下传输这份文件到服务器的受限目录，权限设为 600。文件包含全部账号的凭据摘要、行程和草稿，请勿放进网站目录或镜像。旧服务保留到验证完成。

在空卷、首次 `up` 之前，使用下面命令，将路径替换为可信快照的实际路径。脚本会校验 SQLite 并清除会话，遇到已有数据库会停止。

```sh
docker compose run --rm -T --no-deps journal node restore.cjs < /private/path/snapshot.sqlite
docker compose up -d
```

**全新空站**。跳过导入，先启动。仅在私密终端查看一次性管理员密码，登录 admin 后立即修改，再开放访问。

```sh
docker compose up -d
docker compose exec -T journal cat /app/data/首次登录.txt
```

## 3. 反向代理与验收

以下片段放入已有 TLS 站点的 server 块，将 WEB_PORT 替换为实际数字。适用于 Nginx 在宿主机上的情况。若代理在另一个容器里，请让两者加入同一个私有 Docker 网络，将上游改为 `http://journal:18743`，并去掉不需要的主机映射。独占域名根路径，关闭站点代理缓存，勿缓存 /api/。

```nginx
location / {
    client_max_body_size 17m;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_http_version 1.1;
    proxy_cache off;
    proxy_pass http://127.0.0.1:WEB_PORT;
}
```

使用 `nginx -t` 检查成功后再重载。用 `docker compose ps` 检查健康状态，`docker compose logs --tail=60 journal` 查看启动信息。公网只通过 HTTPS 访问，不开放容器端口。HTTP 跳转到 HTTPS。

用手机蜂窝网络登录，检查账号、历史和行程规划。检查图标、上传封面、分享副本、地图唤起、打卡和手动备份。添加到主屏幕后，在该入口重新登录，主动保存离线快照，打开飞行模式后重新打开并解锁。不同手机和应用内浏览器对地图跳转、安装和日历导入的支持有差异。

## 4. 维护与恢复

- 主库在 /app/data/journal.sqlite，独立备份卷在 /app/backups。管理员完成首次改密后，每日自动快照一次，启动时检查并每 30 分钟补查。默认保留 14 天，最短 7 天，最长 30 天。手动备份间隔至少一分钟。快照会清除会话并校验完整性。
- 可用 `docker compose cp journal:/app/backups/. /private/path/backups/` 拉取到受限目录，定期另做加密异机备份。同机不同卷仍会受同一主机故障影响。
- 恢复时停止旧实例，保留旧镜像和数据卷，使用新的 Compose 项目名和空卷。依次用 `docker compose -p xinglvji-recovery pull`、`docker compose -p xinglvji-recovery run --rm -T --no-deps journal node restore.cjs < /private/path/snapshot.sqlite` 和 `docker compose -p xinglvji-recovery up -d` 验证。失败时停止恢复实例，再启动旧实例。不要同时向两套服务写入，不要执行 `down -v`。
- 升级前备份。保留 .env 和卷，更新 Compose 中的固定版本，执行 `docker compose pull` 和 `docker compose up -d`。静态图片缓存最长一天。服务没有内置远程备份或跨主机同步。
