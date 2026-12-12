# OpenFilm Studio for Axion UserService

This directory contains the Axion adapter for the [OpenFilm fork](https://github.com/axion-kernel/axion-agent-skill-openfilm). The upstream source is [openfilm/openfilm](https://github.com/openfilm/openfilm). Keep the fork's `main` aligned with upstream and carry the integration changes on `codex/openfilm-userservice`.

The workspace-scoped service declares a prefix-aware `studio` endpoint. A request's public mount comes from the reverse proxy. Studio keeps page navigation in the URL fragment and uses the mount prefix on requests for assets, HTTP APIs and WebSocket upgrades. The CLI and local Studio keep their native routes.

## Build and stage

1. Run `pnpm install --frozen-lockfile` from the repository root.
2. Run `pnpm --filter openfilm build:ui`.
3. Run `pnpm pack --pack-destination <output-directory>` from `packages/openfilm`. The package also builds the editor entry for the isolated UserService sidebar.
4. Install the built archive in the trusted Node package prefix with `npm install --prefix <node-prefix> --omit=dev <openfilm-archive>`. Supply that prefix's `node_modules` through the standard `NODE_PATH` of the host's UserService process environment. Publish `axion/skill` to the Skill catalog. The launcher resolves `openfilm/server` from the prepared runtime.

Run `node --test packages/openfilm/studio/server/public-browser.test.mjs` to check the native and mounted request paths.

## Integration status

The mounted editor accepts the workspace owner's request proof from the UserService proxy. Each launch gets its own verification key. The editor checks the proof on HTTP and WebSocket requests, and native Studio continues to use its own authentication. The launcher publishes the editor, read-only film preview and interactive plugin endpoints on the standard Portal and Relay path. Each listener verifies the proof for its own endpoint. OpenFilm still checks every plugin write against the project grant and file rules. The editor uses the sidebar's HTTP and WebSocket bridge when it runs in an isolated frame. The same build package retains native Studio's browser entry.

The managed film preview opens on the read-only endpoint. Its time control draws an exact picture. Playback uses the OpenFilm renderer to produce short video segments with the film's audio, plays them through the sidebar's existing HTTP bridge, and cancels pending rendering when the preview closes. The in-editor stage tools use the native preview implementation.

An authored plugin page in the managed sidebar uses the same UserService entry contract as the editor. Mark one bundled JavaScript entry with `<script type="module" data-axion-service-entry>` and use `axionUserService.fetch` for resources. The `project` query value on `axionUserService.entryPath` holds the plugin's project-relative URL. The editor's plugin page lets the workspace owner grant or revoke OpenFilm's write permission. It shows the grant's project scope and the file patterns declared by the plugin. Native plugin pages continue to use their own browser URLs.

Embedded V3 Web has verified project creation, media upload, project events, video export, frame scrubbing and plugin permission changes against a packaged OpenFilm release.
