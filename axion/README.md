# OpenFilm Studio for Axion UserService

This directory contains the Axion adapter for the [OpenFilm fork](https://github.com/axion-kernel/axion-agent-skill-openfilm). The upstream source is [openfilm/openfilm](https://github.com/openfilm/openfilm). Keep the fork's `main` aligned with upstream and carry the integration changes on `codex/openfilm-userservice`.

The workspace-scoped service declares a prefix-aware `studio` endpoint. A request's public mount comes from the reverse proxy. Studio keeps page navigation in the URL fragment and uses the mount prefix on requests for assets, HTTP APIs and WebSocket upgrades. The CLI and local Studio keep their native routes.

## Build and stage

1. Run `pnpm install --frozen-lockfile` from the repository root.
2. Run `pnpm --filter openfilm build:ui`.
3. Run `pnpm pack --pack-destination <output-directory>` from `packages/openfilm`.
4. Copy `axion/skill` to staging and install the resulting OpenFilm archive in the staged Skill's `service/backend` directory, using `npm install --omit=dev <openfilm-archive>`. The launcher resolves `openfilm/server` from that installation.

Run `node --test packages/openfilm/studio/server/public-browser.test.mjs` to check the native and mounted request paths.

## Integration status

The mounted editor preserves Studio's own authentication. The service card is ready for production use once the UserService-to-application authorization and the independent preview and plugin browser origins have been integrated and verified through the side panel. The launcher publishes only the editor endpoint during development.
