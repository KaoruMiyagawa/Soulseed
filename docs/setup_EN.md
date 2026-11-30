[Back to README](../README_EN.md) · [简体中文](setup.md)

# Install, run, and build

## Try the candidate

Install the Windows 2.10.0-rc.1 candidate alongside beta.14. In **Local mode → Model settings**, choose an OpenAI-compatible model. Saving settings is separate from sending a request. For local Ollama, use `http://127.0.0.1:11435/v1` with an installed model ID and a local placeholder key. The same settings page manages request limits, the autonomy pause, and proactive contact.

Select **Independent service** on Windows or open the Android connection screen. Enter the same trusted HTTPS Core address and account on both. Android requires a reachable Core. There is no default public service or built-in account. Production Core disables model replies. The separate mobile browser demo is described below.

## Develop and test

Use x64 Python and Node.js/npm. From the repository root:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
npm.cmd --prefix frontend ci
.\start-development.ps1
```

The development UI uses `http://127.0.0.1:5174/`. The backend listens only on `127.0.0.1:8001` and uses `backend/data/soulseed-development.db`. Press Ctrl+C to stop the launcher’s child processes. The development endpoint is local only.

```powershell
.venv\Scripts\python.exe backend/scripts/run_isolated.py tests
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run dev:mobile
```

Isolated tests use temporary databases. The mobile demo runs at `http://127.0.0.1:5180/mobile-preview/` with preset content. Native Android candidate builds use the service entry.

## Build

See [Windows builds](windows-build.md) for the toolchain and output. Android requires JDK 21, Android SDK 36 and Build Tools 36.0.0. Configure local tool and SDK paths with environment variables. Keep absolute paths and signing keys outside Git.

```powershell
npm.cmd --prefix frontend run sync:android
Push-Location frontend/android
.\gradlew.bat :app:assembleRelease
Pop-Location
```

Sign the Release APK with your own protected key. The acceptance APK used a development signature. The candidate identities keep both platforms separate from existing installations. Building does not replace an installed application.

## Independent Core

On Linux amd64 with Docker, prepare protected data, backup, and TLS directories outside the repository. Create `core.env` based on the [production environment template](../deploy/core.production.env.example). The client address, port, certificate and `SOULSEED_CORE_ORIGIN` must agree. Core binds to loopback by default. Configure an explicit private listener and firewall rules for controlled private-network access.

```bash
core() { docker compose --env-file /secure/core.env -f compose.core.production.yaml "$@"; }
core build core
core run --rm --no-deps core init --owner my-owner
core run --rm --no-deps core setup-accounts
core run --rm --no-deps core add-account --user my-owner
core up -d --no-build
core ps
```

The account command prompts for the password. Create individuals in the client after startup. An imported `soulseed-core:2.10.0-rc.1` image can replace the build step. Keep live data and Windows DPAPI credentials in their own stores. See [candidate verification](integration-candidate.md) and the [M4 backup and restore mechanism](core-m4.md#自动备份与恢复).
