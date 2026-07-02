## Goal
Deploy MindMesh in three forms — live website, installable PWA, and cross-platform desktop app — and connect the custom domain `mindmesh.com`.

## Phase 1 — PWA Foundation
1. **Generate app icons** from the MindMesh logo (192×192, 512×512 PNGs) and save to `public/`.
2. **Create `public/manifest.webmanifest`** with `name`, `short_name`, `display: "standalone"`, `theme_color`, `background_color`, and icon references.
3. **Update `src/routes/__root.tsx`** head to include:
   - `<link rel="manifest" href="/manifest.webmanifest" />`
   - `<meta name="theme-color" content="..." />`
   - Apple touch icon link tags.
4. **Add offline support** via `vite-plugin-pwa` with `generateSW` and a guarded registration wrapper that never registers in Lovable preview/dev (following the PWA skill rules).

## Phase 2 — Publish & Custom Domain
1. **Run a security scan** to clear any critical findings before publishing.
2. **Publish** to the default Lovable subdomain (`mindmesh.lovable.app`).
3. **Connect `mindmesh.com`** — guide the user to:
   - Add A records for `@` and `www` pointing to `185.158.133.1`
   - Add the TXT verification record in their DNS provider
   - Mark `www.mindmesh.com` as primary so the root redirects to it.

## Phase 3 — Desktop Apps (Electron)
1. **Set `base: "./"`** in `vite.config.ts` so assets resolve under `file://`.
2. **Create `electron/main.cjs`** (CommonJS) with a `BrowserWindow` loading `dist/index.html`. Use `contextIsolation: true`, `nodeIntegration: false`.
3. **Update `package.json`** — add `"main": "electron/main.cjs"` and a `package:electron` script.
4. **Install** `electron` and `@electron/packager` as dev dependencies.
5. **Build & package** for all three platforms:
   - `npx vite build`
   - `npx @electron/packager . "MindMesh" --platform=win32,darwin,linux --arch=x64 --out=electron-release --overwrite`
6. **Archive** outputs:
   - Linux → `.tar.gz`
   - macOS → `.zip`
   - Windows → `.zip`
   Place archives under `/mnt/documents/` for download.

## Notes
- The user must own `mindmesh.com` (or buy it) before Phase 2 domain setup can complete.
- Desktop apps are packaged from the same web build; no separate code changes needed beyond the base path.
- Offline support is scoped to cached app shell and assets; API calls still need network unless the user explicitly requests full offline data persistence.