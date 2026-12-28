# Horizon CLI

Run Horizon Code in your terminal with Node.js 22 or newer and a local model with tool calling. The package bundles the native engine for Windows x64, Linux x64 (Ubuntu 24.04 baseline) and macOS on Apple silicon. The desktop app is optional.

## Install

Download [horizon-cli.tgz](https://github.com/gutsofpratik/horizon/releases/download/cli-v0.1.0/horizon-cli.tgz) and open a terminal in the download folder. The [release page](https://github.com/gutsofpratik/horizon/releases/tag/cli-v0.1.0) includes the SHA-256 checksum.

```sh
npm install -g ./horizon-cli.tgz
horizon --help
```

The GitHub Packages mirror uses the repository owner's scope. With GitHub Packages read access, use `npm install -g @gutsofpratik/horizon-cli --registry=https://npm.pkg.github.com`.

## Choose a model

Start a local OpenAI-compatible server. Horizon uses the first model listed at `http://127.0.0.1:1234/v1/models` by default. To save a different endpoint and model, replace `MODEL_ID` with a model you have installed.

```sh
horizon setup --url http://127.0.0.1:11434/v1 --model MODEL_ID
horizon doctor
```

Only HTTP loopback IPs are accepted. Set `HORIZON_MODEL_API_KEY` in your environment if the server requires a key. The CLI does not save it in the configuration. For a single invocation, pass the model options directly or set `HORIZON_URL` and `HORIZON_MODEL`.

For a local Strata 0.1.79 installation, choose a trusted profile under its config directory. Horizon starts the model on the first prompt and stops it when you quit. The initial load can take a few minutes.

```sh
horizon setup --strata-profile "/path/to/Strata/config/model.json"
```

## Work in a project

```sh
cd my-project
horizon
horizon "Explain how the tests are organized"
horizon -C ../another-project "Summarize this repository"
echo "What does this project do?" | horizon
```

In chat, use `/new` for a fresh conversation, `/help` for usage, or `/exit` to quit. Ctrl+C interrupts the session. In single-prompt mode, answers go to stdout and diagnostics go to stderr.

**Horizon can read and edit files in the selected folder.** Use a trusted project and review changes. The harness requests approval before executing commands. Noninteractive runs deny those requests. Model input can include workspace content. By default the CLI stores settings and per-project history under `~/.horizon/cli`. Set `HORIZON_CLI_HOME` to move this directory outside your workspace. Launching from your home folder or a drive root uses a scratch directory by default.

## Build from source

From the repository root, run `cargo build --locked --release --manifest-path harness/Cargo.toml`. Set `HORIZON_HARNESS` to the absolute path of the compiled executable in `harness/target/release`, then run `npm --prefix cli test` and `node cli/src/horizon.mjs --help`.

To release, update the package version and install URL, then push a matching `cli-vX.Y.Z` tag. The CLI workflow builds and tests each platform, publishes the package to GitHub Packages and attaches the same archive and checksum to a separate CLI release. Public npm releases use the `@mindofpratik` scope and require a separate publish from the authenticated maintainer account.
