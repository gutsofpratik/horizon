# Horizon v1.0.0

This release contains the Horizon v1.0.0 source code. **Windows, macOS, and Linux builds are coming soon.** The latest downloadable desktop build is [Horizon v0.3.3](https://github.com/gutsofpratik/horizon/releases/tag/v0.3.3).

## What's new in v1.0.0

- **CopilotKit agent runtime.** Built-in conversations use CopilotKit and AG-UI to stream model responses and pass tool calls through Horizon’s permission checks and task-specific tool selection.
- **GenOffice document tools.** 28 actions on the managed worker cover Word documents, spreadsheets, presentations, and PDFs. You can edit charts and formulas, replace or delete slides, fill PDF forms, and convert files between supported formats.
- **Open Computer Use.** Nine actions let the agent inspect running apps on the managed desktop and interact with their windows using clicks, scrolling, dragging, and keyboard input.
- **Browser hardening.** The browser control connection stays private to the process. Browsing from the managed worker blocks private network and loopback addresses.
- **Artifact saving and document search.** New artifacts and revisions save in a single operation. Research tasks can search the configured provider for public PDF, Word, and PowerPoint files.
- **Chat, Work, and Code workspaces.** The sidebar lets you switch between conversation and tutoring, file-based work, and repository-focused coding. Each conversation remembers its workspace and guidance style.
- **Shared desktop and web interface.** Model setup, runtime settings, and workspace screens share components across editions. This release also includes fixes for missing downloaded models and CUDA runtime setup.

[Runtime integrations and tool catalog](https://github.com/gutsofpratik/horizon/blob/v1.0.0/docs/HORIZON_RUNTIME_INTEGRATIONS.md) · [Full changes since v0.3.3](https://github.com/gutsofpratik/horizon/compare/v0.3.3...v1.0.0)

## Source downloads

- [Source ZIP](https://github.com/gutsofpratik/horizon/releases/download/v1.0.0/Horizon-1.0.0-source.zip)
- [Source tar.gz](https://github.com/gutsofpratik/horizon/releases/download/v1.0.0/Horizon-1.0.0-source.tar.gz)
- [SHA-256 checksums](https://github.com/gutsofpratik/horizon/releases/download/v1.0.0/SHA256SUMS.txt)

[Build from source](https://github.com/gutsofpratik/horizon/tree/v1.0.0#build-from-source).
