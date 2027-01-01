FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN addgroup --system relay \
    && adduser --system --ingroup relay --no-create-home relay

COPY requirements.txt ./
RUN pip install --no-cache-dir --requirement requirements.txt

COPY relay.py ./

USER relay

EXPOSE 9080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9080/healthz', timeout=3)"]

# 访问日志只保留路径，避免记录回调的签名和加密验证串。
CMD ["gunicorn", "--bind", "0.0.0.0:9080", "--workers", "2", "--threads", "4", "--timeout", "30", "--access-logfile", "-", "--access-logformat", "%(h)s %(m)s %(U)s %(s)s %(L)s", "--error-logfile", "-", "relay:create_app()"]
