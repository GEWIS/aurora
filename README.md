<p align="center">
  <img src="https://raw.githubusercontent.com/GEWIS/aurora-backoffice/develop/public/layout/images/helmet-black.svg" alt="Aurora" width="120"/>
</p>

<h1 align="center">Aurora</h1>

<p align="center">
  <b>Software suite for DMX lighting, narrowcasting, and music integration</b>
</p>

<p align="center">
  <a href="https://github.com/GEWIS/aurora-core/blob/master/LICENSE"><img src="https://img.shields.io/github/license/GEWIS/aurora-core.svg" alt="License"></a>
  <a href="https://github.com/GEWIS/aurora-core/issues"><img src="https://img.shields.io/github/issues/GEWIS/aurora-core" alt="Issues"></a>
  <a href="https://github.com/GEWIS/aurora-core/commits/develop"><img src="https://img.shields.io/github/commit-activity/m/GEWIS/aurora-core" alt="Commit Activity"></a>
  <a href="https://github.com/GEWIS/aurora-core"><img src="https://img.shields.io/github/languages/code-size/GEWIS/aurora-core" alt="Code Size"></a>
</p>

---

## Overview

Aurora is the software suite that integrates and synchronizes DMX lighting, narrowcasting screens, and currently playing music — developed by and for [Study Association GEWIS](https://gewis.nl).

The system is built around a **publish-subscribe architecture**. The **core** serves as the central hub: it receives commands and state changes, and pushes them in real time to all connected subscribers over SocketIO WebSockets. End users control Aurora through the **backoffice** web interface, which communicates with the core over HTTP.

## Architecture

```
┌─────────────┐  HTTP   ┌──────────────┐  SocketIO    ┌─────────────────────┐
│  Backoffice │ ──────▶ │              │ ──────────▶  │ Narrowcasting Screen│
│  (web UI)   │         │  Aurora Core │              └─────────────────────┘
└─────────────┘         │              │  SocketIO    ┌─────────────────────┐
                        │  (publisher) │ ──────────▶  │  Audio Player       │
┌─────────────┐  HTTP   │              │              └─────────────────────┘
│ Beat        │ ──────▶ │              │  SocketIO    ┌─────────────────────┐
│ Detector    │         │              │ ──────────▶  │  DMX Lights Proxy   │
└─────────────┘         └──────────────┘              └─────────────────────┘
                                │
                             SocketIO
                                │
                        ┌───────▼────────┐
                        │ Lights         │
                        │ Simulator      │
                        └────────────────┘
```

All subscribers authenticate with an API key, then maintain a persistent SocketIO connection to receive real-time commands. Subscribers may additionally fetch data from the core over HTTP as needed.

## Repositories

| Repository                                                            | Role                                                                                       | Tech                         |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------- |
| `aurora-core` (this repo)                                             | Central publisher — receives commands and pushes state to all subscribers                  | TypeScript, NodeJS, SocketIO |
| `aurora-backoffice` (this repo)                                       | Web management UI for humans to control Aurora                                             | TypeScript, Vue, OpenVue     |
| `aurora-client` (this repo)                                           | Narrowcasting screen client — displays posters and information on screens                  | TypeScript, React, SocketIO  |
| `aurora-lights-simulator` (this repo)                                 | Lights effect development tool — top-down room simulator for DMX output without hardware   | TypeScript, React, SocketIO  |
| [aurora-audio-player](https://github.com/GEWIS/aurora-audio-player)   | Audio subscriber — plays music as commanded by the core                                    | TypeScript, NodeJS           |
| [aurora-lights-proxy](https://github.com/GEWIS/aurora-lights-proxy)   | DMX controller bridge — forwards DMX packets from core to ArtNet hardware                  | Python, Art-Net              |
| [aurora-beat-detector](https://github.com/GEWIS/aurora-beat-detector) | Real-time beat detection — sends beat events to core so lights sync to music automatically | TypeScript, NodeJS           |

## Prerequisites

- **Node.js 22+** — [Download](https://nodejs.org/)
- **pnpm** — [Install](https://pnpm.io/installation) (enabled via `corepack enable` on Node.js 16.13+)
- **Git** — [Download](https://git-scm.com/)

## Quick Start

This repository contains the Aurora Core. For development setup of the core itself, see [apps/aurora-core/README.md](apps/aurora-core/README.md).

```bash
# Clone the repository
git clone https://github.com/GEWIS/aurora-core.git
cd aurora-core

# Install all dependencies (monorepo)
pnpm install

# Generate the API client (@gewis/aurora-api-client) used by the backoffice and client
pnpm sync

# Set up environment
cp apps/aurora-core/.env.example apps/aurora-core/.env

# Start developing
cd apps/aurora-core && pnpm dev
```

## Development with Docker Compose

The monorepo includes a one-command Docker Compose setup that runs the core, backoffice, client (narrowcasting), lights simulator, and their dependencies together.

### Prerequisites

- **Docker** with Compose V2 (included in Docker Desktop / Docker Engine 25+)
- **Node.js 22+** with **pnpm** (for the dev scripts only)

### Quick start

```bash
# Start everything
pnpm dev
```

If you ran this setup before and dependencies have changed since (for example, a new workspace package was added), run `docker compose down -v` once first. The cached `node_modules` volume is not updated automatically.

This will:

1. Start the **core** (`http://localhost:3000`) with a pre-seeded SQLite database (GEWIS data set)
2. Start the **backoffice** (`http://localhost:8080`)
3. Start the **client** (`http://localhost:8081`) with Vite dev server proxying API calls to the core
4. Start the **lights simulator** (`http://127.0.0.1:8082`, using `127.0.0.1` so its session cookie stays isolated from `localhost`)
5. Wait for the core to be ready and the database seeded
6. Extract the first screen's and lights controller's API keys from the database
7. Open the client, backoffice, lights simulator, and API docs in your browser
8. Stay running in the foreground — press **Ctrl-C** to stop the environment gracefully

### Teardown

```bash
docker compose down
```

Containers are removed but the `node_modules` volume is kept for fast restarts. To fully reset:

```bash
docker compose down -v    # also removes cached node_modules
```

## External Integrations

Aurora Core integrates with several external services for extended functionality:

| Service                                                | Purpose                                              | Required Env      |
| ------------------------------------------------------ | ---------------------------------------------------- | ----------------- |
| [Spotify](https://developer.spotify.com/dashboard)     | Currently playing track display                      | `SPOTIFY_*`       |
| [Trello](https://developer.atlassian.com/cloud/trello) | Poster content management for narrowcasting          | `TRELLO_*`        |
| [NS](https://ns.nl)                                    | Train departure information on narrowcasting posters | `NS_API_KEY`      |
| [SudoSOS](https://github.com/GEWIS/sudosos-backend)    | Borrel (event) poster generation                     | `SUDOSOS_API_URL` |

### SudoSOS tills

Aurora can manage the machines that show the SudoSOS point of sale (POS). It lists them, shows whether they are online, and can reload them or return them to their home POS. Tills are disabled by default. To enable them:

1. Set `SudoSOS.TillURL` in the server settings to the address of the POS. It must start with `https://`; only `http://localhost` is also accepted, outside production.
2. Turn on both `SudoSOS` and `SudoSOS.Tills`.
3. Create one till for every machine, and open `/till?key=<key>` on the client address on that machine. Do not share a key between machines: Aurora can only reload the machine that connected last.

SudoSOS itself still decides who may use a till, through its own pairing.

## Integration API

If you want to integrate your own service with Aurora — to fetch data, send commands, or build a custom subscriber — see the [Integrations README](apps/aurora-core/src/modules/auth/integration/README.md) in the core for detailed documentation on authentication and the available endpoints.

## Contributing

1. Fork the repository.
2. Create a feature branch: `git checkout -b feat/your-feature-name`.
3. Make your changes.
4. Run tests: `pnpm --filter @gewis/aurora-core test`.
5. Run linting: `pnpm lint`.
6. Commit using [Conventional Commits](https://www.conventionalcommits.org/): `git commit -m "feat: add your feature"`.
7. Push: `git push origin feat/your-feature-name`.
8. Open a Pull Request.

Issues and contributions go through the [GEWIS/aurora issue tracker](https://github.com/GEWIS/aurora/issues) and follow the [AI Contribution Policy](https://github.com/GEWIS/aurora/blob/develop/AI_POLICY.md).

## License

Copyright © 2023-2026 Study Association GEWIS — Some rights reserved.

Aurora is licensed under the **GNU Affero General Public License v3.0 or later**. See the [LICENSE](LICENSE) file for details.
