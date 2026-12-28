#!/usr/bin/env bash
set -euo pipefail

macos_version="$(sw_vers -productVersion)"
[[ "$macos_version" == "${EXPECTED_MACOS_MAJOR:-27}".* && "$(uname -m)" == arm64 ]]
echo "Checking Horizon on macOS $macos_version (Apple Silicon)"

scratch="$(mktemp -d "$RUNNER_TEMP/horizon-macos-smoke.XXXXXX")"
mount="$scratch/dmg"
mkdir "$mount"
trap 'hdiutil detach "$mount" >/dev/null 2>&1 || true' EXIT

images=(src-tauri/target/release/bundle/dmg/*.dmg)
[[ "${#images[@]}" == 1 && -f "${images[0]}" ]]
hdiutil attach -readonly -nobrowse -mountpoint "$mount" "${images[0]}"
apps=("$mount"/*.app)
[[ "${#apps[@]}" == 1 && -d "${apps[0]}" ]]
app="$scratch/Horizon.app"
ditto "${apps[0]}" "$app"
hdiutil detach "$mount"
trap - EXIT

executable=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")
[[ "$(lipo -archs "$app/Contents/MacOS/$executable")" == arm64 ]]
codesign --verify --deep "$app"
open -n "$app"

origin=http://127.0.0.1:3001
for ((attempt=0; attempt<60; attempt++)); do
  if curl --fail --silent --max-time 2 "$origin/api/health" > "$scratch/health.json"; then
    break
  fi
  sleep 1
done
if [[ ! -s "$scratch/health.json" ]]; then
  tail -n 50 "$HOME/Library/Application Support/OpenClaude/desktop-backend.err.log" || true
  echo 'Horizon did not start its desktop backend.' >&2
  exit 1
fi

node --input-type=module - "$scratch/health.json" <<'NODE'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const health = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
assert.equal(health.app, 'Horizon');
assert.equal(health.status, 'ok');
assert.equal(health.version, version);
assert.equal(health.desktopOwned, true);
const page = await fetch('http://127.0.0.1:3001/desktop/new');
assert.equal(page.status, 200);
const script = (await page.text()).match(/<script\b[^>]*\bsrc="(\/desktop\/assets\/[^"]+\.js)"/);
assert.ok(script, 'The desktop page must reference a packaged frontend script');
const asset = await fetch(new URL(script[1], page.url));
assert.equal(asset.status, 200);
assert.match(asset.headers.get('content-type') ?? '', /javascript/);
await asset.body.cancel();
NODE

cat > "$scratch/window.swift" <<'SWIFT'
import AppKit
import CoreGraphics

let url = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
for _ in 0..<40 {
    let app = NSWorkspace.shared.runningApplications.first {
        $0.bundleURL?.standardizedFileURL.path == url.path
    }
    let windows = CGWindowListCopyWindowInfo(
        [.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID
    ) as? [[String: Any]] ?? []
    if let pid = app?.processIdentifier, windows.contains(where: {
        ($0[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value == pid &&
        ($0[kCGWindowLayer as String] as? NSNumber)?.intValue == 0
    }) {
        exit(0)
    }
    Thread.sleep(forTimeInterval: 0.5)
}
fputs("The installed Horizon app did not show a desktop window.\n", stderr)
exit(1)
SWIFT
swift "$scratch/window.swift" "$app"
echo "Horizon opened a desktop window and served its desktop assets on macOS $macos_version (Apple Silicon)." | tee -a "$GITHUB_STEP_SUMMARY"
