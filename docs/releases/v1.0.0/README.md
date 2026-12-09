# Horizon v1.0.0

This release contains the Horizon v1.0.0 source code. **The Windows x64 preview is available.** v1.0.0 builds for macOS and Linux are coming soon. [Windows x64 preview](https://github.com/gutsofpratik/horizon/releases/tag/v1.0.0-windows-preview.1) · [Horizon v0.3.3 desktop builds](https://github.com/gutsofpratik/horizon/releases/tag/v0.3.3)

## What's new in v1.0.0

- **CopilotKit agent runtime.** Built-in conversations use CopilotKit and AG-UI to stream model responses and pass tool calls through Horizon’s permission checks and task-specific tool selection.
- **GenOffice document tools.** 28 actions on the managed worker cover Word documents, spreadsheets, presentations, and PDFs. You can edit charts and formulas, replace or delete slides, fill PDF forms, and convert files between supported formats.
- **Open Computer Use.** Nine actions let the agent inspect running apps on the managed desktop and interact with their windows using clicks, scrolling, dragging, and keyboard input.
- **Browser hardening.** The browser control connection stays private to the process. Browsing from the managed worker blocks private network and loopback addresses.
- **Artifact saving and document search.** New artifacts and revisions save in a single operation. Research tasks can search the configured provider for public PDF, Word, and PowerPoint files.
- **Chat, Work, and Code workspaces.** The sidebar lets you switch between conversation and tutoring, file-based work, and repository-focused coding. Each conversation remembers its workspace and guidance style.
- **Shared desktop and web interface.** Model setup, runtime settings, and workspace screens share components across editions. This release also includes fixes for missing downloaded models and CUDA runtime setup.

[Runtime integrations and tool catalog](https://github.com/gutsofpratik/horizon/blob/v1.0.0/docs/HORIZON_RUNTIME_INTEGRATIONS.md) · [Full changes since v0.3.3](https://github.com/gutsofpratik/horizon/compare/v0.3.3...v1.0.0)

## Horizon companion projects

- **Horizon Models.** Find model recommendations for local chat, reasoning, and coding, including options such as Qwen3.5 and gpt-oss. The catalog points to upstream downloads and explains runtime compatibility and estimated RAM and VRAM needs. In Horizon, select a local model or connect a provider under **Settings → Models**. [Horizon Models](https://github.com/gutsofpratik/Horizon-Models)
- **Horizon Skills.** Browse installable workflow instructions for software, documents, research, and other tasks. The repository includes a searchable catalog, downloadable packages, and upstream license notices. [Horizon Skills](https://github.com/gutsofpratik/Horizon-Skills)

## Packages

**Horizon Tools MCP package · planned.** Horizon Tools will make Horizon’s built-in tools available to clients that support the Model Context Protocol (MCP). The project README describes the planned package. [Horizon Tools](https://github.com/gutsofpratik/Horizon-Tools)

## Source downloads

- [Source ZIP](https://github.com/gutsofpratik/horizon/releases/download/v1.0.0/Horizon-1.0.0-source.zip)
- [Source tar.gz](https://github.com/gutsofpratik/horizon/releases/download/v1.0.0/Horizon-1.0.0-source.tar.gz)
- [SHA-256 checksums](https://github.com/gutsofpratik/horizon/releases/download/v1.0.0/SHA256SUMS.txt)

[Build from source](https://github.com/gutsofpratik/horizon/tree/v1.0.0#build-from-source).
