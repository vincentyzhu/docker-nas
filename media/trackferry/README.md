# TrackFerry

将 NAS 上的本地音乐投放到小爱音箱，也可以在音箱开启接管后用语音点歌。适用于装有 Docker Compose 的 NAS。

## 部署

将本目录复制到 NAS 的部署位置。在 `docker-compose.yml` 中，把 `source: /path/to/music` 改成已有音乐目录的绝对路径。按 NAS 上的用户调整 `PUID` 和 `PGID`，确保该用户能读取音乐目录并写入 `./cache`。

```bash
mkdir -p cache
vim docker-compose.yml
docker compose config --quiet
docker compose up -d
docker compose logs trackferry
```

默认使用宿主机网络。用浏览器打开 `http://<NAS内网IP>:18561`，输入日志里的初始化码并设置管理密码。音箱也要能访问这个地址。电视端默认使用 TCP `18562`，不用时可以将 `TRACKFERRY_TV_LISTEN` 设为 `off`。

## 扫描曲库和连接音箱

1. 在「设置 → 曲库 → 音乐文件夹」启用本地曲库并扫描。
2. 用米家扫码登录绑定小爱音箱的小米账号，在「设置 → 小爱音箱」确认取歌地址。
3. 先从网页选一首歌投放试播。需要语音点歌时，在「音箱」页将目标音箱切到「接管」。
4. 在「曲库 → 歌单」创建歌单并加入歌曲。可以对音箱说「小爱同学，播放通勤歌单」。

音箱无法播放 FLAC 等无损格式时，可改用 `madrays/trackferry:ffmpeg`，再在音箱设置开启「无损转 MP3」。

## 备份与更新

备份 `./data` 可保留数据库、歌单、设置和登录凭据。音乐文件在各自的 NAS 目录中备份，`./cache` 可以重新生成。更新镜像前先备份数据，再执行 `docker compose pull` 和 `docker compose up -d`。

[项目主页](https://github.com/madrays/trackferry) · [官方部署教程](https://github.com/madrays/trackferry/blob/main/docs/deployment.md)
