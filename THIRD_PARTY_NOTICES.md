# Third-party notices

The Windows installer uses the unmodified 7-Zip 26.06 standalone extractor.
7-Zip is licensed under the GNU LGPL with additional terms described in its
license file. The installed package includes its license and corresponding
source archive in `backend/licenses/7zip`. [7-Zip](https://www.7-zip.org/) ·
[7-Zip 26.06 source](https://github.com/ip7z/7zip/releases/download/26.06/7z2606-src.tar.xz)

The MIT license at the repository root covers original Horizon code. It does
not replace licenses for third-party software, fonts, skills, plugins, models or
services. Horizon is independent of Anthropic and does not include its private
system prompts or restricted desktop skill packs.

## Source and desktop releases

- React, Vite, Fastify, Tauri, llama-cpp-python and their dependencies retain their
  original licenses and copyright notices. Exact JavaScript dependency versions
  and license identifiers are recorded in `package-lock.json` and in the desktop
  package's `backend/licenses/npm-inventory.json`.
- Desktop packages include original license/notice files under
  `backend/licenses/npm/`, and preserve license files in the bundled production
  packages. Packages with source-availability requirements are accompanied by
  corresponding-source archives or source links in that directory.
- Node.js is distributed under its own license and third-party notices, copied
  verbatim to `backend/node/LICENSE`.
- The bundled CPython distribution is provided by python-build-standalone. Its
  original Python and bundled dependency licenses are preserved in
  `backend/python/`. Exact download URLs and SHA-256 checksums are pinned in
  `scripts/release/inputs.json` and the release's runtime manifest.
- DM Sans and Lora fonts retain their SIL Open Font License notices. Font files
  are not licensed under the application's MIT license.
- Mermaid and its diagram dependencies retain their original licenses. Any ELK
  dependency is covered by the Eclipse Public License; corresponding-source
  information accompanies the release notices. No claim is made that an
  upstream dependency is authored by Horizon.
- Windows desktop functionality uses Microsoft WebView2 and Windows APIs.
  WebView2 Runtime is Microsoft software subject to Microsoft's terms, not the
  application's MIT license. The dependency helper installs the official runtime
  when requested; it does not bypass license or administrator requirements.

## Optional downloads and services

Model weights are not included. Each downloaded model has its own license,
hardware requirements and supported input formats. CUDA, NVIDIA drivers, Docker
Desktop and downloaded inference wheels have their own terms. The installer
does not redistribute NVIDIA drivers or private model files.

Docker images are built from the included Dockerfile and download upstream
packages. Those packages retain their own licenses. Docker Desktop installation
is optional and requires acceptance of Docker's license; commercial subscription
requirements may apply.

Only original Horizon skills are bundled in this application repository.
Skills installed from Horizon-Skills include their upstream license file.
Official Claude plugins are retrieved from their official upstream repository,
not mirrored as Horizon-owned software. Installing a skill or extension does
not change its license or grant permissions beyond the application's controls.

See the pinned manifests and upstream license files for the controlling terms.

## Adopted agent backend source

AionCore and aionrs are used under Apache-2.0. Their original license files
are retained in `third-party/engine/licenses/`. Pinned revisions, source archive
checksums and Horizon patches are recorded in `third-party/engine/sources.json`.
`third-party/engine/NOTICE` retains attribution. The build downloads verified
upstream archives and applies those patches into an ignored local `vendor/` directory.
The backend component build copies these notices into its output. The original
Horizon code remains subject to the repository license.


## Agent and managed worker integrations

- CopilotKit Runtime and AG-UI package versions and dependency metadata are recorded in the npm lockfile.
- The Windows runtime pack and Linux x64 worker include the GenOffice 0.13.886 document engine and its upstream Apache-2.0 LICENSE and NOTICE.
- The Windows runtime pack and Linux worker include Open Computer Use 1.1.6 and its MIT license.
- On Windows, Horizon downloads [SearXNG source](https://github.com/searxng/searxng/tree/41017942909eb759cf3f0ed820d7b8001582ef0a) under AGPL-3.0-or-later and runs it as a separate localhost service. The installation retains the upstream license and applies the Windows compatibility change in `server/search/windows-searxng.ts`.
