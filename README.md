# Limited Hunter

A Chrome extension (Manifest V3) that watches the price of a Roblox limited and buys it within the limit you set.

> **Warning:** the Roblox Terms of Use forbid automated buying tools. Your account can be warned or terminated. Use at your own risk. Not affiliated with Roblox.

## Install
**Windows (updates itself):** download `LimitedHunter-Setup.cmd` from the [latest release](https://github.com/Defineci/limited-hunter/releases/latest) and run it.

**Other systems:** unzip `limited-hunter.zip` from the release, open `chrome://extensions`, turn on Developer mode and choose *Load unpacked*.

## Use
1. Sign in on roblox.com, open a limited item and click the extension icon.
2. Set the highest price per copy and the quantity, then confirm.
3. **Test mode is on after installing** (no Robux is spent). Turn it off under Settings; new requests then buy for real.

Features: price history with your limit drawn on it, cheapest listings, ask-first or automatic buying, pause and edit, purchase history, 10 languages (follows the browser by default).

## Safety rules
- Nothing above your limit, never more than the quantity you asked for.
- Every purchase asks first unless you choose automatic for that request.
- A purchase with an unknown result counts as bought and pauses the request.
- Verification (2-step or captcha), sign-out or an account change pauses it.
- Requests are deleted when the browser closes.

## Release
Raise `version` in `extension/manifest.json` and push to `main`. Tests: `node test/safety.js`.
