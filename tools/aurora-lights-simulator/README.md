# Aurora Lights Simulator

Development tool that connects to Aurora Core as a lights controller (`dmx_packet` over `/lights`) and renders a top-down 2D room view of DMX output without physical lighting hardware.

> **Warning:** Each lights controller only keeps one active `/lights` socket in Aurora Core. Running the simulator replaces any real `aurora-lights-proxy` connected to the same controller — use locally only, never against production.

## Prerequisites

- Node.js 22+
- pnpm

## Development setup

The easiest way is running the full dev suite from the monorepo root:

```bash
pnpm dev
```

This starts the simulator at `http://127.0.0.1:8082` already authenticated as the seeded lights controller (`127.0.0.1` isolates its session cookie from `localhost:8080` / `localhost:8081`).

To run standalone against a local core on `http://localhost:3000`:

```bash
pnpm install
pnpm --filter @gewis/aurora-lights-simulator run dev
```

Then visit `http://127.0.0.1:8082/?key=CONTROLLER_API_KEY` (or paste the controller API key in the login form).

## Room layout

The GEWIS room and its fixture positions are defined in `src/model/layouts/gewis.ts`. Lights groups are matched by name; groups missing from the layout are listed below the room.
