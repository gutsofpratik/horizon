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
  Horizon is a desktop and web AI workspace for chat, coding, research, and documents. Work with local models or connect a provider, and keep conversations, files, and tools together in a project.
</p>

<p align="center">
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-windows-x64-setup.exe"><img src="https://img.shields.io/badge/Windows-x64_setup-A3482F?style=for-the-badge&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTAgMGg3djdIMHpNOSAwaDd2N0g5ek0wIDloN3Y3SDB6TTkgOWg3djdIOXoiLz48L3N2Zz4%3D" alt="Download the Windows x64 installer"></a>
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-macos-arm64.dmg"><img src="https://img.shields.io/badge/macOS-14%2B_%C2%B7_Apple_silicon-A3482F?style=for-the-badge&amp;logo=apple&amp;logoColor=white" alt="Download for macOS 14 or later on Apple silicon"></a>
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-linux-x64.AppImage"><img src="https://img.shields.io/badge/Linux-x64_AppImage-A3482F?style=for-the-badge&amp;logo=linux&amp;logoColor=white" alt="Download the Linux x64 AppImage"></a>
</p>

<p align="center">
  <a href="#install-horizon">Downloads</a> ·
  <a href="#harness-benchmark">Benchmark</a> ·
  <a href="docs/TOOL_CATALOG.md">Tool catalog</a> ·
  <a href="https://github.com/gutsofpratik/Horizon-Models">Horizon Models</a> ·
  <a href="https://github.com/gutsofpratik/Horizon-Skills">Horizon Skills</a>
</p>

![Horizon v2.0.0 chat workspace in the light theme](docs/images/v2/chat.png)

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

The coding harness supplies relevant source up front, trims tool replies sent back to the model, and uses file hashes already observed in the current turn to avoid redundant reads before an edit. It still rejects edits when the file has changed on disk.

## What’s new in v2.0.0

### Code and agent runtime

- **Rust coding harness with the Copilot SDK.** The Horizon interface now connects eligible Code conversations to the packaged Rust harness for one local repository. It streams replies and tool activity back into the conversation. Use a project linked to the repository and a compatible local model.
- **48 tools in the Rust harness.** The catalog covers code intelligence, commands, Git and edit recovery, browser actions, project memory and skills, web and MCP, and task orchestration. Standalone harness sessions can activate the 40 optional tools for later turns. [Full coding tool catalog](docs/TOOL_CATALOG.md)
- **Eight tools per coding turn.** The dedicated path sends the current message, limited to 200 characters, and the definitions for `exec`, `read`, `write`, `patch`, `search`, `inspect`, `verify`, and `discover`. In later rounds it includes tool results from that turn. Horizon requests approval for commands that need it.
- **Code settings and activity.** Inspect project instruction sources and tool permissions. The conversation shows tool activity, approvals, and context used as they become available.

### Conversations, projects, and research

- **Incognito.** The header says **You’re incognito**. A black frame marks the session in light mode and a white frame marks it in dark mode.
- **Search, branches, and Trash.** Find messages and related workspace items, compare conversation branches, and recover chats moved to Trash. Save frequently used prompts to a personal or project library.
- **Project context.** The project view brings conversations, files, references, and instructions together. Choose project-specific memory when a project should use its own saved context.
- **Research controls.** Set domain filters and a source limit, then follow searches and evidence in the activity timeline. The embedded browser now has searchable bookmarks.
- **Files and artifacts.** Rename or duplicate artifacts and organize PDF pages from the preview. Document and image actions expose conversion, page edits, and other operations when their runtime or provider is configured.
- **Automations and teams.** Preview recurring schedule times, archive automations, review run history, and manage queued messages. Use the Goals and Workspace Runs views to follow progress and team templates to start a team.

### Models and desktop

- **Model settings.** Review managed-model disk usage, filter local and remote model usage, and export usage to CSV. Choose a dictation microphone, use read-aloud with a supported voice, and set response styles.
- **Native desktop packages.** Windows x64, Apple Silicon macOS, and Linux x64 packages include the desktop backend and coding harness. The macOS 27 packaging check opens the installed DMG app and checks the desktop window, backend, and frontend assets.

## Screenshots

These are captures of the v2.0.0 shared interface in the web edition with demo data.

| Project workspace | Incognito in light mode |
| --- | --- |
| ![Project workspace showing conversations, instructions, and project context](docs/images/v2/project.png) | ![Incognito conversation in light mode with the black frame and status label](docs/images/v2/incognito.png) |

| Plugins | Activity sidebar | Model menu |
| --- | --- | --- |
| ![Plugins screen showing skills and connectors](docs/images/v2/plugins.png) | ![Chat with the activity sidebar open and shortcuts for pages, slides, and files](docs/images/v2/activity-sidebar.png) | ![Model menu showing the cloud model list and model category controls](docs/images/v2/model-menu.png) |

## Install Horizon

Download [v2.0.1 for Windows](https://github.com/gutsofpratik/horizon/releases/tag/v2.0.1) or [v2.0.0 for macOS and Linux](https://github.com/gutsofpratik/horizon/releases/tag/v2.0.0).

| Platform | Downloads | Installation |
| --- | --- | --- |
| Windows x64 | [Setup](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-windows-x64-setup.exe) · [Portable ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-windows-x64-portable.zip) | Run setup or extract the entire ZIP and open `Horizon.exe`. Requires WebView2. |
| macOS 14+ on Apple Silicon | [DMG](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-macos-arm64.dmg) · [App ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-darwin-arm64.zip) | Open the DMG, drag Horizon to Applications, then open it. |
| Linux x64, Ubuntu 24.04 baseline | [DEB](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-linux-x64.deb) · [AppImage](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-linux-x64.AppImage) · [Portable ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/Horizon-2.0.0-linux-x64.zip) | Install the DEB with `sudo apt install ./Horizon-2.0.0-linux-x64.deb`, make the AppImage executable, or extract the ZIP and run `Start-Horizon.sh`. |

Check downloads against the SHA-256 checksums for [Windows](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/SHA256SUMS.txt) or [macOS and Linux](https://github.com/gutsofpratik/horizon/releases/download/v2.0.0/SHA256SUMS.txt). Install model weights and GPU drivers for your machine separately.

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

