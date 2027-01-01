# Limited Hunter

**English** · [Türkçe](README.tr.md)

A Chrome extension (Manifest V3) that watches the price of a Roblox limited and buys it within the limit you set.

> [!WARNING]
> The Roblox Terms of Use forbid automated buying tools. Your account can be warned or terminated. Use at your own risk. Not affiliated with Roblox.

<sub>Screenshots show sample data.</sub>

## Contents

[Features](#features) · [Requirements](#requirements) · [Install](#install) · [How to use](#how-to-use) · [Settings](#settings) · [Safety rules](#safety-rules) · [Updating](#updating) · [Uninstall](#uninstall) · [Troubleshooting](#troubleshooting)

## Features

- Automatic buying within your limit, asking first or not, for 1 to 50 copies.
- The cheapest listings with seller and serial number. Buy any of them by hand.
- Price chart for 30, 90 or 180 days with your limit drawn on it.
- Pause, edit and remove requests. Purchase history.
- Test mode that spends no Robux, on by default.
- 10 languages, following the browser by default.

## Requirements

- Chrome 120 or newer, or another Chromium browser of the same age.
- Signed in to [roblox.com](https://www.roblox.com) in the same browser.
- The automatic installer and updater need Windows 10 or 11.

## Install

### Windows (recommended, updates itself)

1. Download [**LimitedHunter-Setup.cmd**](https://github.com/Defineci/limited-hunter/releases/latest/download/LimitedHunter-Setup.cmd) and double-click it. If Windows shows a warning, choose **More info → Run anyway**.
2. The installer puts the extension in `%USERPROFILE%\LimitedHunter\extension` and copies that path to your clipboard.
3. Open `chrome://extensions` and turn on **Developer mode**.
4. Click **Load unpacked**, paste the path and confirm.
5. Pin Limited Hunter from the puzzle-piece menu.

### Other systems (manual)

Download [limited-hunter.zip](https://github.com/Defineci/limited-hunter/releases/latest/download/limited-hunter.zip), extract it into a folder you will keep and load that folder as in steps 3 to 5.

## How to use

Leave **Test mode** on while you learn how it behaves.

### 1. Open a limited item

Sign in on roblox.com, open the page of a resellable limited and click the extension icon. The top shows the cheapest and average price. Below are three tabs: **Auto-buy**, **Resellers** and **Chart**.

### 2. Set up auto-buy

1. Type the **max price per copy**, drag the slider, or use a shortcut (cheapest, average −10%, average −20%).
2. Choose the **quantity**.
3. Under **When one is found**, choose **Ask me first** or **Buy automatically**.
4. Press **Buy 1** or **Buy N**.

<img src="docs/item-en.png" width="400" alt="Auto-buy tab">

### 3. Confirm the request

A summary shows the most that can be spent and warns you, for example, if your limit is far above average or your balance may not cover it. Automatic mode also needs a ticked box.

<img src="docs/confirm-request-en.png" width="400" alt="Confirm request">

### 4. Wait for a match

With **Ask me first**, a small window opens when a listing is within your limit and shows the price and seller. You have 45 seconds to press **Buy** or **Skip**. A skipped listing is not offered again; an unanswered one is left alone for 2 minutes.

<img src="docs/ask-window-en.png" width="380" alt="Purchase confirmation window">

### 5. Manage your requests

The **Home** tab lists your requests. The icons on each card pause, edit or remove it; a stopped request has a **Resume** button and a waiting one **Open confirmation**. **Cancel all requests** removes everything. The **History** tab shows what was bought and the total spent.

<img src="docs/requests-en.png" width="400" alt="Open requests">

Requests are cancelled when you close the browser.

### Buy one listing by hand

On the **Resellers** tab press **Buy** next to a listing and confirm. It is bought only if it is still the same copy at the same price, and it does not count toward an open request. Test mode applies here too.

<img src="docs/sellers-en.png" width="400" alt="Resellers tab">

### Price chart

The **Chart** tab shows 30, 90 or 180 days with the lowest, highest and average price. The dashed line is your limit. Point at the chart to read one day.

<img src="docs/chart-en.png" width="400" alt="Chart tab">

## Settings

<img src="docs/settings-en.png" width="400" alt="Settings">

| Setting | What it does |
|---|---|
| Language | Follows the browser, or one of 10 languages. |
| Test mode | Shows what would be bought without spending Robux. Applies to requests you create afterwards and to buying by hand. |
| Always keep at least (R$) | No purchase takes your balance below this. |
| Check every (seconds) | How often listings are read, 1 to 25 (default 2). Shorter intervals can hit Roblox's rate limit. |
| Sound | Plays a sound when the confirmation window opens. |

To buy for real, switch **Test mode** off and confirm. Open requests keep the mode they were created with.

## Safety rules

- A request never pays above your limit or buys more than the quantity you asked for.
- Every purchase asks first unless you choose automatic for that request.
- A listing bought by hand must still be the same copy at the same price.
- A purchase with an unknown result counts as bought and pauses the request.
- Verification (2-step or captcha), sign-out or an account change pauses it.
- A request pauses after 3 failed purchases or when the balance is not enough.
- Requests are deleted when the browser closes.

## Updating

With the Windows installer a scheduled task (`LimitedHunterUpdate`) looks for a new release every 10 minutes. The extension does not reload while you have an unfinished request.

## Uninstall

1. Remove the extension on `chrome://extensions`.
2. Run `schtasks /delete /tn LimitedHunterUpdate /f`.
3. Delete the `%USERPROFILE%\LimitedHunter` folder.

## Troubleshooting

| Problem | What to do |
|---|---|
| The **Item** tab is missing | Open an item page whose address contains `/catalog/`, then click the icon. |
| "This isn’t a resellable limited" | Requests work only for limiteds with resale listings. |
| A request says it stopped | Read the reason on its card, sort it out on roblox.com and press **Resume**. |
| Too many requests | Raise the check interval. |
| "Manifest file is missing or unreadable" | Choose the folder that directly contains `manifest.json`. |

## For developers

Robux is spent only by `doBuy()` (requests) and `buyNow()` (a listing bought by hand) in `extension/background.js`. Tests: `node test/safety.js`. To release, raise `version` in `extension/manifest.json` and push to `main`.
