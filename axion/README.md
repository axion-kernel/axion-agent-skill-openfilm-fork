# OpenFilm Studio for Axion UserService

This directory contains the Axion adapter for the [OpenFilm fork](https://github.com/axion-kernel/axion-agent-skill-openfilm). The upstream source is [openfilm/openfilm](https://github.com/openfilm/openfilm). Keep the fork's `main` aligned with upstream and carry the integration changes on `codex/openfilm-userservice`.

The workspace-scoped service declares a prefix-aware `studio` endpoint. A request's public mount comes from the reverse proxy. Studio keeps page navigation in the URL fragment and uses the mount prefix on requests for assets, HTTP APIs and WebSocket upgrades. The CLI and local Studio keep their native routes.

## Build and stage

1. Run `pnpm install --frozen-lockfile` from the repository root.
2. Run `pnpm --filter openfilm build:ui`.
3. Run `pnpm pack --pack-destination <output-directory>` from `packages/openfilm`.
4. Install the built archive in the trusted Node package prefix with `npm install --prefix <node-prefix> --omit=dev <openfilm-archive>`. Supply that prefix's `node_modules` through the standard `NODE_PATH` of the host's UserService process environment. Publish `axion/skill` to the Skill catalog. The launcher resolves `openfilm/server` from the prepared runtime.

Run `node --test packages/openfilm/studio/server/public-browser.test.mjs` to check the native and mounted request paths.

## Integration status

The mounted editor accepts the workspace owner's request proof from the UserService proxy. Each launch gets its own verification key. The editor checks the proof on HTTP and WebSocket requests, and native Studio continues to use its own authentication. The launcher publishes the editor endpoint. The Axion integration uses the standard Portal and Relay path. Preview and plugins still need end-to-end verification through the side panel.
