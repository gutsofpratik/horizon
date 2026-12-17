<h1 align="center">
  <img src="public/horizon.svg" width="48" height="48" alt=""><br>
  Horizon
</h1>

<p align="center">
  <a href="https://github.com/gutsofpratik/horizon/actions/workflows/quality.yml"><img src="https://img.shields.io/github/actions/workflow/status/gutsofpratik/horizon/quality.yml?branch=main&amp;label=CI&amp;logo=github" alt="Source quality CI status"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-245B9E" alt="MIT license"></a>
  <a href="#install-horizon"><img src="https://img.shields.io/badge/Download-Free-26733A" alt="Free to download"></a>
</p>

<p align="center">
  <strong>Local-first AI for chat, coding, and documents.</strong><br>Use your own models, teach Horizon your workflow, and keep the work in one place.
</p>

<p align="center">
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-windows-x64-setup.exe"><img src="https://img.shields.io/badge/Windows-x64_setup-A3482F?style=for-the-badge&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTAgMGg3djdIMHpNOSAwaDd2N0g5ek0wIDloN3Y3SDB6TTkgOWg3djdIOXoiLz48L3N2Zz4%3D" alt="Download the Windows x64 installer"></a>
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-macos-arm64.dmg"><img src="https://img.shields.io/badge/macOS-14%2B_%C2%B7_Apple_silicon-A3482F?style=for-the-badge&amp;logo=apple&amp;logoColor=white" alt="Download for macOS 14 or later on Apple silicon"></a>
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-linux-x64.AppImage"><img src="https://img.shields.io/badge/Linux-x64_AppImage-A3482F?style=for-the-badge&amp;logo=linux&amp;logoColor=white" alt="Download the Linux x64 AppImage"></a>
</p>

<p align="center">
  <a href="#install-horizon">Downloads</a> ·
  <a href="#what-you-can-do">Features</a> ·
  <a href="#harness-benchmark">Benchmark</a> ·
  <a href="docs/TOOL_CATALOG.md">Tool catalog</a> ·
  <a href="https://github.com/gutsofpratik/Horizon-Models">Horizon Models</a> ·
  <a href="https://github.com/gutsofpratik/Horizon-Skills">Horizon Skills</a>
</p>

[![Horizon walkthrough showing activity, a project, plugins, and the Code workspace](docs/images/v2/horizon-walkthrough.gif)](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-walkthrough.mp4)

Walkthrough and screenshots captured in Horizon with demo data. [Watch the MP4](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-walkthrough.mp4)

**Horizon 2.0.1 passed 30/30 coding tasks and scored 86.9/100** in the six-metric Strata benchmark. On that workload, Horizon used **26% fewer tokens per verified task** and finished a median task **2.7× as fast as Claude Code** on the same local model. Horizon passed both attempts on **10/12** repeat tasks. [See all six metrics](#harness-benchmark)

## What you can do

| Chat with your choice of model | Edit and verify a repository |
| --- | --- |
| [![Horizon model picker showing cloud and local model categories](docs/images/v2/model-menu.png)](docs/images/v2/model-menu.png) | [![Horizon Code conversation with an example edit summary and test results](docs/images/v2/code.png)](docs/images/v2/code.png) |
| Draft, brainstorm, or analyze documents. Run a supported local model or connect a provider, then choose the model for each conversation. | Give Code a repository and a task. It finds relevant files, makes focused edits, and surfaces tool activity, check results, and approval requests. |

| Reuse skills and connect tools | Keep context together in Projects |
| --- | --- |
| [![Horizon plugin catalog with reusable skills and connectors](docs/images/v2/plugins.png)](docs/images/v2/plugins.png) | [![Horizon project with conversations, instructions, files, and memory controls](docs/images/v2/project.png)](docs/images/v2/project.png) |
| Save recurring instructions and reference material as skills. Browse plugins and connect extra tools or services through MCP. | Keep related chats, files, repository context, and instructions in one project. Give the project its own memory when the work needs separate context. |

| Turn research into deliverables | Schedule recurring work |
| --- | --- |
| [![Horizon conversation with the activity sidebar and artifact shortcuts visible](docs/images/v2/activity-sidebar.png)](docs/images/v2/activity-sidebar.png) | [![Horizon Automations listing sample tasks and their schedules](docs/images/v2/automations.png)](docs/images/v2/automations.png) |
| Limit research to relevant sources, follow activity, and work with documents, slides, and files beside the conversation. | Schedule a regular project brief or checklist. Preview future runs, choose the project and tools, and review run history. |

## Harness benchmark

Horizon, Claude Code, and OpenCode each ran 30 Python repair tasks on the same local Qwen4-35B-A3B model served by Strata. The six metrics are weighted equally. OpenCode is the uplift baseline. Reliability uses the 12 tasks with a matched second attempt.

![Horizon scores 86.9 out of 100, Claude Code scores 72.9, and OpenCode scores 66.7.](docs/images/v2/harness-scorecard.png)

| Metric | Horizon 2.0.1 | Claude Code 2.1.348 | OpenCode 2.5.1 |
| --- | ---: | ---: | ---: |
| Resolution rate | 100.0% (30/30) | 100.0% (30/30) | 100.0% (30/30) |
| Harness uplift | +0.0 pp | +0.0 pp | +0.0 pp |
| Tool call success rate | 88.1% (52/59) | 76.6% (85/111) | 100.0% (140/140) |
| Tokens per verified task | 4,318 | 5,832 | 24,922 |
| Median execution latency | 2.75 s | 7.53 s | 8.39 s |
| Reliability (passed both attempts) | 83.3% (10/12) | 100.0% (12/12) | 100.0% (12/12) |
| **Six-metric score** | **86.9/100** | **72.9/100** | **66.7/100** |

[Scoring rules and trial data](docs/benchmarks/strata-harness-scorecard-2.0.1.md)

## What’s new in v2.0.1

The Code harness supplies relevant source early, reuses file hashes already observed during the turn, and returns shorter tool results to the model. That cuts back-and-forth reads and prompt overhead. Edits still check whether files have changed on disk. [Release notes](https://github.com/gutsofpratik/horizon/releases/tag/v2.0.1)

## Install Horizon

Get [v2.0.1 for Windows and Linux](https://github.com/gutsofpratik/horizon/releases/tag/v2.0.1). The [previous macOS build](https://github.com/gutsofpratik/horizon/releases/tag/v2.0.0) is available while the v2.0.1 macOS build runs.

| Platform | Downloads | Installation |
| --- | --- | --- |
| Windows x64 | [Setup](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-windows-x64-setup.exe) · [Portable ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-windows-x64-portable.zip) | Run setup or extract the entire ZIP and open `Horizon.exe`. Requires WebView2. |
| macOS 14+ on Apple Silicon | [DMG](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-macos-arm64.dmg) · [App ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-darwin-arm64.zip) | Open the DMG, drag Horizon to Applications, then open it. |
| Linux x64, Ubuntu 24.04 baseline | [DEB](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-linux-x64.deb) · [AppImage](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-linux-x64.AppImage) · [Portable ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-linux-x64.zip) | Install the DEB with `sudo apt install ./Horizon-2.0.1-linux-x64.deb`, make the AppImage executable, or extract the ZIP and run `Start-Horizon.sh`. |

Check downloads against the [Windows and Linux checksums](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/SHA256SUMS.txt) or the [macOS checksums](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/SHA256SUMS.txt). Install model weights and GPU drivers for your machine separately.

The Windows package is unsigned. The Mac package is ad hoc signed, so Gatekeeper may require approval on first launch. If macOS blocks a verified download, follow [Apple’s guide to safely opening Mac apps](https://support.apple.com/en-us/102445).

### First run

1. Create a local profile in the desktop app. Each profile has separate conversations and settings.
2. Import or download a model from the model library, or add a provider. Settings → Runtime shows the status of desktop dependencies.
3. Use **Chat** for conversations, **Work** for research and files, or **Code** for repository work. To use the Rust coding harness, attach one local repository to a project and start an eligible Code conversation with a compatible local model.
4. Add optional [skills](https://github.com/gutsofpratik/Horizon-Skills) or connect services through Settings as needed.

## Tools and runtimes

| Use case | Where to start |
| --- | --- |
| Coding in a local repository | [48-tool harness catalog](docs/TOOL_CATALOG.md) and the [Rust harness README](harness/README.md) |
| Use Horizon tools from another AI client | [GitHub package](https://github.com/gutsofpratik/horizon/pkgs/npm/horizon-tools) · [MCP setup guide](https://github.com/gutsofpratik/Horizon-Tools#readme) |
| Word, Excel, PowerPoint, and PDF | [GenOffice and runtime integrations](docs/HORIZON_RUNTIME_INTEGRATIONS.md) |
| Models, providers, and assistants | [Generated ecosystem inventory](docs/inventory/ecosystem.json) |
| Source and platform requirements | [Desktop platform matrix](src-tauri/platform-requirements.json) |

The application selects tools based on the task, provider, edition, runtime availability, and approvals. The web edition shares the main interface and host model services. Local desktop control requires a desktop broker, and browser sessions use an explicitly configured execution environment for remote terminal or computer actions.

### Profiles and permissions

Use separate profiles for separate saved work. Incognito creates an ephemeral conversation. Tool actions that need confirmation surface an approval in the app. macOS Screen Recording and Accessibility permissions apply to relevant computer tools. Linux desktop and browser capabilities depend on the graphical session. See the [runtime guide](docs/HORIZON_RUNTIME_INTEGRATIONS.md) for details.

## Build from source

Install Node.js 22.22+ and stable Rust. Desktop builds also require the platform toolchain and webview dependencies listed in the [native workflow](.github/workflows/native-packages.yml).

```sh
npm ci
npm run desktop
```

To build and serve the web edition on local port 3002:

```sh
npm run build
node --import tsx server/web.ts
```

Use `npm run lint`, `npm run typecheck`, `npm run test:platform-ui`, and `npm run test:contract` for source and behavior checks. Run `npm run check:tool-scenarios` to check the application’s registered schemas and `npm run inventory:ecosystem` to generate the 48-tool harness catalog and JSON inventory.

### Build release installers

Build Windows x64 on a local Windows host with Node.js 22, Rust with the MSVC toolchain, Go, and 7-Zip. Run these commands in PowerShell.

```powershell
npm ci
node scripts/release/prepare-python.mjs
$env:OPENCLAUDE_PYTHON_ROOT = Join-Path $PWD.Path '.local/redistributable-python/win32-x64/python'
npm run package:native
node scripts/release/verify-native-packages.mjs
```

Build Linux x64 in a local Ubuntu 24.04 environment with Node.js 22, Rust, and the [Linux desktop dependencies](.github/workflows/native-packages.yml). A local Ubuntu VM or container can provide that environment on Windows.

```sh
npm ci
node scripts/release/prepare-python.mjs
export OPENCLAUDE_PYTHON_ROOT="$PWD/.local/redistributable-python/linux-x64/python"
npm run package:native
node scripts/release/verify-native-packages.mjs
```

For macOS, select `macos` in the [native packaging workflow](.github/workflows/native-packages.yml). It builds the Apple Silicon packages on macOS 27 and launches Horizon from the DMG before uploading artifacts.

## Contributing and licensing

Open an [issue](https://github.com/gutsofpratik/horizon/issues) with the Horizon version, operating system, and steps to reproduce. See the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).

