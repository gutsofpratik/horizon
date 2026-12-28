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
  <strong>Chat, write, and build with local AI.</strong><br>Download a model in Horizon, work with your files, and pick up your projects where you left off.
</p>

<p align="center">
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-windows-x64-setup.exe"><img src="https://img.shields.io/badge/Windows-x64_setup-A3482F?style=for-the-badge&amp;logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNiAxNiI%2BPHBhdGggZmlsbD0iI2ZmZiIgZD0iTTAgMGg3djdIMHpNOSAwaDd2N0g5ek0wIDloN3Y3SDB6TTkgOWg3djdIOXoiLz48L3N2Zz4%3D" alt="Download the Windows x64 installer"></a>
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-macos-arm64.dmg"><img src="https://img.shields.io/badge/macOS-14%2B_%C2%B7_Apple_silicon-A3482F?style=for-the-badge&amp;logo=apple&amp;logoColor=white" alt="Download for macOS 14 or later on Apple silicon"></a>
  <a href="https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-linux-x64.AppImage"><img src="https://img.shields.io/badge/Linux-x64_AppImage-A3482F?style=for-the-badge&amp;logo=linux&amp;logoColor=white" alt="Download the Linux x64 AppImage"></a>
</p>

<p align="center">
  <a href="#install-horizon">Downloads</a> ·
  <a href="#installer-checks">Installer tests</a> ·
  <a href="#what-you-can-do">Features</a> ·
  <a href="#harness-benchmark">Benchmark</a> ·
  <a href="docs/TOOL_CATALOG.md">Tool catalog</a> ·
  <a href="https://github.com/gutsofpratik/Horizon-Models">Horizon Models</a> ·
  <a href="https://github.com/gutsofpratik/Horizon-Skills">Horizon Skills</a>
</p>

[![Horizon walkthrough showing activity, a project, plugins, and the Code workspace](docs/images/v2/horizon-walkthrough.gif)](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-walkthrough.mp4)

Walkthrough and screenshots captured in Horizon with demo data. [Watch the MP4](https://github.com/gutsofpratik/horizon/releases/download/v2.0.1/Horizon-2.0.1-walkthrough.mp4)

**Horizon 2.0.1 passed 30/30 coding tasks and scored 86.9/100** in the six-metric harness benchmark. On that workload, Horizon used **26% fewer tokens per verified task** and finished a median task **2.7× as fast as Claude Code** on the same local model. Horizon passed both attempts on **10/12** repeat tasks. [See all six metrics](#harness-benchmark)

## What you can do

| Download and run local AI | Build features and fix bugs |
| --- | --- |
| [![Horizon’s model library with models you can download and run locally](docs/images/v2/local-model-library.png)](docs/images/v2/local-model-library.png) | [![Horizon Code walkthrough showing two portfolios, a café website, and a fix for an intermittent search bug](docs/images/v2/code-workflow.gif)](docs/images/v2/code-workflow.gif) |
| Download a model from Horizon’s library and start using it in the same app. You can also connect a cloud model and switch between light and dark mode. [Model picker](docs/images/v2/model-menu.png) · [Dark mode](docs/images/v2/dark-mode.png) | Ask Horizon to add a feature, fix a bug, or write tests. See which files changed and what passed. |

| Search the web and write reports | Create documents and artifacts |
| --- | --- |
| [![Horizon searching the web, comparing sources, and opening a report with references](docs/images/v2/web-research.gif)](docs/images/v2/web-research.gif) | [![Horizon opening an illustrated article, showing its HTML, and previewing a printable checklist](docs/images/v2/document-artifacts.gif)](docs/images/v2/document-artifacts.gif) |
| Find sources, compare answers, and turn the results into a report with references. | Turn a prompt, some notes, or a file into a first draft. Preview and export documents, slides, diagrams, and other work from your chat. |

| Save time with plugins and skills | Keep your work organized |
| --- | --- |
| [![Horizon’s catalog of plugins, skills, and connectors](docs/images/v2/plugins.png)](docs/images/v2/plugins.png) | [![A Horizon project with its conversations, instructions, and files](docs/images/v2/project.png)](docs/images/v2/project.png) |
| Add plugins for the tools you use and save your usual steps as a skill. Reuse them for reports, coding, or reviews. | Keep chats, files, and instructions for the same job in one project, ready when you come back. |

| Automate repeat tasks | Split work across AI teams |
| --- | --- |
| [![Horizon Automations listing sample tasks and their schedules](docs/images/v2/automations.png)](docs/images/v2/automations.png) | [![Horizon Teams showing a planner, a reviewer, and their tasks](docs/images/v2/teams.png)](docs/images/v2/teams.png) |
| Schedule weekly summaries, checklists, or follow-ups. Preview when they’ll run and look back at what happened. | Give several AI assistants different jobs, such as planning, writing, and reviewing. Follow their progress together. |

## What’s new in v2.0.2

- **Schedule a report for later.** Horizon checks for the output file when the scheduled task runs.
- **Resume unfinished drafts.** Reopen a saved draft, keep the previous text, and add the missing details before publishing.
- **Find the right plugin.** Horizon gives more weight to skill descriptions that match your request word for word.
- **Package your work.** ZIP exports count each file once when you select both a folder and files inside it.

## Install Horizon

Download [Horizon v2.0.2](https://github.com/gutsofpratik/horizon/releases/tag/v2.0.2) for Windows, macOS, or Linux.

| Platform | Downloads | Installation |
| --- | --- | --- |
| Windows x64 | [Setup](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-windows-x64-setup.exe) · [Portable ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-windows-x64-portable.zip) | Run setup or extract the entire ZIP and open `Horizon.exe`. Requires WebView2. |
| macOS 14+ on Apple Silicon | [DMG](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-macos-arm64.dmg) · [App ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-darwin-arm64.zip) | Open the DMG, drag Horizon to Applications, then open it. |
| Linux x64, Ubuntu 24.04 baseline | [DEB](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-linux-x64.deb) · [AppImage](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-linux-x64.AppImage) · [Portable ZIP](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/Horizon-2.0.2-linux-x64.zip) | Use the commands below for DEB or AppImage. For the ZIP, extract the entire folder and run `Start-Horizon.sh`. |

Check downloads against the [SHA-256 checksums](https://github.com/gutsofpratik/horizon/releases/download/v2.0.2/SHA256SUMS.txt). Install model weights and GPU drivers for your machine separately.

The Windows package is unsigned. The Mac package is ad hoc signed, so Gatekeeper may require approval on first launch. If macOS blocks a verified download, follow [Apple’s guide to safely opening Mac apps](https://support.apple.com/en-us/102445).

### Linux quick start

Open a terminal in the download folder. On Ubuntu, install the DEB and open **Horizon** from the applications menu.

```sh
sudo apt install ./Horizon-*-linux-x64.deb
```

To run the AppImage directly, use the following commands in a folder containing one Horizon AppImage.

```sh
chmod +x ./Horizon-*-linux-x64.AppImage
./Horizon-*-linux-x64.AppImage
```

### Installer checks

[View GitHub Actions results](https://github.com/gutsofpratik/horizon/actions/workflows/test-installers.yml) · [v2.0.2 test run](https://github.com/gutsofpratik/horizon/actions/runs/52253338180)

For each new desktop release, GitHub Actions downloads the published installers and checks each file against the release checksums. Each runner opens Horizon, checks that its desktop service reports the expected version and ready storage, and loads the packaged interface script.

| Download | Test environment | Launch check | v2.0.2 |
| --- | --- | --- | --- |
| Windows Setup | Windows x64 | Run setup silently and check for a responsive installed window. | [Passed](https://github.com/gutsofpratik/horizon/actions/runs/52253338180/job/161589538760) |
| macOS DMG | macOS 27 on Apple silicon | Mount the image, copy the app, verify its signature, and check for an on-screen window. | [Passed](https://github.com/gutsofpratik/horizon/actions/runs/52253338180/job/161589538671) |
| Linux DEB | Ubuntu 24.04 x64 | Install the package and find the Horizon window on a virtual display. | [Passed](https://github.com/gutsofpratik/horizon/actions/runs/52253338180/job/161589538721) |
| Linux AppImage | Ubuntu 24.04 x64 | Launch the executable directly on a virtual display and find the Horizon window. | [Passed](https://github.com/gutsofpratik/horizon/actions/runs/52253338180/job/161589538373) |

These checks cover startup. Model downloads, GPU inference, and the portable ZIPs need separate testing.

### First run

1. Create a local profile in the desktop app. Each profile has separate conversations and settings.
2. Import or download a model from the model library, or add a provider. Settings → Runtime shows the status of desktop dependencies.
3. Use **Chat** for conversations, **Work** for research and files, or **Code** for repository work. To use the Rust coding harness, attach one local repository to a project and start an eligible Code conversation with a compatible local model.
4. Add optional [skills](https://github.com/gutsofpratik/Horizon-Skills) or connect services through Settings as needed.

## Harness benchmark

Horizon, Claude Code, and OpenCode each ran 30 Python repair tasks on the same local Qwen4-35B-A3B model. The six metrics are weighted equally. OpenCode is the uplift baseline. Reliability uses the 12 tasks with a matched second attempt.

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

[Scoring rules and trial data](docs/benchmarks/strata-harness-scorecard-2.0.1.md) · [Multi-file benchmark and large-workspace stress test](docs/benchmarks/strata-harness-complex-2.0.1.md)

### Try a project

Start a **Work** project and attach a CSV. Ask Horizon to produce a report you can check against the source.

> Group these orders by customer, count each order ID once, and exclude canceled orders. Show the totals in a table and save a Markdown summary. Ask me before choosing between conflicting rows.

Open the saved summary, compare one customer’s total with the CSV, and ask Horizon to turn the table into a chart. Keep the conversation in the project so its instructions and files are available next time.

## Tools and runtimes

| Use case | Where to start |
| --- | --- |
| Coding in a local repository | [48-tool harness catalog](docs/TOOL_CATALOG.md) and the [Rust harness README](harness/README.md) |
| Run Horizon Code in a terminal | [Horizon CLI installation and model setup](cli/README.md) |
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

Push a stable version tag such as `v2.0.2` from `main` after setting the matching app version. GitHub builds the Windows x64 setup and portable ZIP, the Linux x64 DEB, AppImage and portable ZIP, and the Apple Silicon DMG and ZIP. GitHub retries failed jobs up to twice and publishes the release after all packages pass verification, with a checksum file and signed Windows update metadata. [Desktop release workflow](.github/workflows/publish-desktop.yml)

Run the same workflow manually to build all three platforms and download the artifacts without publishing a release.

To build Windows x64 locally for development, use Node.js 22, Rust with the MSVC toolchain, Go, and 7-Zip. Run these commands in PowerShell.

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

