FROM python:3.12-slim-bookworm AS base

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

USER 10001:10001
EXPOSE 8443
HEALTHCHECK --interval=20s --timeout=5s --start-period=15s --retries=3 \
    CMD ["python", "-m", "app.core_server", "healthcheck"]
ENTRYPOINT ["python", "-m", "app.core_server"]
CMD ["serve"]

FROM base AS production-source
USER root
COPY app/ app/
RUN rm app/core_mock.py && touch .core-production

FROM base AS production
COPY --from=production-source /srv/soulseed/app/ app/
COPY --from=production-source /srv/soulseed/.core-production .core-production

FROM base AS development
COPY app/ app/
