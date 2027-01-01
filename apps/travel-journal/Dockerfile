FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production BACKUP_DIR=/app/backups TZ=Asia/Shanghai
RUN mkdir /app/data /app/backups && chown node:node /app/data /app/backups && chmod 700 /app/data /app/backups
COPY initialize.cjs restore.cjs server.cjs build.cjs storage.cjs model.js app.js points.js mobile.js footprints.js account.js sw.js ./
COPY favicon.ico favicon.svg template.html app.webmanifest style.css base.css account.css mobile.css art.svg icons.json lucide-LICENSE.txt journey.webp cities.jpg icon-192.png icon-512.png ./
COPY vendor/atlas.json vendor/qrcode.js vendor/china-map-LICENSE ./vendor/
USER node
EXPOSE 18743
CMD ["node","server.cjs"]
