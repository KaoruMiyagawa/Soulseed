FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    SOULSEED_CORE_HOST=0.0.0.0 \
    SOULSEED_CORE_PORT=8443 \
    SOULSEED_CORE_DATA_DIR=/data

WORKDIR /srv/soulseed
COPY requirements-core.txt .
RUN pip install --disable-pip-version-check --no-cache-dir -r requirements-core.txt \
    && groupadd --gid 10001 soulseed \
    && useradd --uid 10001 --gid 10001 --no-create-home soulseed \
    && install -o 10001 -g 10001 -m 0700 -d /data /backups

COPY app/ app/
USER 10001:10001
EXPOSE 8443
HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 \
    CMD ["python", "-m", "app.core_server", "healthcheck"]
ENTRYPOINT ["python", "-m", "app.core_server"]
CMD ["serve"]
