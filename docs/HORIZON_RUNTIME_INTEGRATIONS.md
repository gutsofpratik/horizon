# Horizon v2.0.0 runtime integrations

Horizon desktop Code uses the bundled Rust harness and the Copilot SDK for eligible conversations on one local repository. The harness implements 48 tools. The desktop Copilot session exposes eight core tools, streams replies and tool events to Horizon, and uses Horizon’s command approval flow. [Full coding tool catalog](TOOL_CATALOG.md)

## Desktop services

- **Models.** Horizon can use a compatible local runner or a configured provider. Download model weights separately. Settings → Runtime shows dependencies and service errors.
- **Windows.** The setup package includes native document and computer-control components. GenOffice handles supported Word, Excel, PowerPoint, and PDF operations. Search can use the managed SearXNG service and supported pages can be rendered in the isolated Obscura worker.
- **macOS.** Horizon bundles the desktop backend in an Apple Silicon app. Approve Screen Recording or Accessibility when you use a feature that requires it.
- **Linux.** The desktop packages target Ubuntu 24.04 libraries. Graphical control and capture depend on the session and installed components.
- **Browser and external services.** An execution environment supplies terminal or desktop access for web sessions that need it. Connectors, providers, and MCP tools require their own configuration and permissions.

[Desktop platform requirements](../src-tauri/platform-requirements.json) · [Install Horizon](../README.md#install-horizon)
