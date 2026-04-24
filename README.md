# Zerodha P&L Downloader

Chrome MV3 browser extension that automates daily P&L data extraction from the Zerodha Console reports page and exports it to a CSV file. Designed for F&O traders who want a day-by-day breakdown of P&L, charges, and trade activity over a date range.

---

## Table of Contents

1. [What It Does](#what-it-does)
2. [Installation](#installation)
3. [User Guide](#user-guide)
4. [CSV Output Format](#csv-output-format)
5. [How Storage Works](#how-storage-works)
6. [Project Structure](#project-structure)
7. [Technical Architecture](#technical-architecture)
8. [Key Implementation Details](#key-implementation-details)
9. [Known Limitations](#known-limitations)
10. [Troubleshooting](#troubleshooting)

---

## What It Does

For each day in a user-specified date range, the extension:

1. Opens the Zerodha Console P&L page
2. Sets Segment to **Futures & Options** and View to **Combined**
3. Sets the date picker to the current day in the loop
4. Submits the filter form
5. Waits for data to load, then extracts:
   - Total count of trades (number of rows in the table)
   - Total quantity traded (sum of the Qty column)
   - Realised P&L
   - Charges & Taxes
   - Other Credits & Debits
   - Net Realised P&L
   - Unrealised P&L
6. Accumulates results across runs in `chrome.storage.local`
7. Allows the user to download the full accumulated dataset as a single CSV at any time

---

## Installation

**Requirements:** Google Chrome (or any Chromium-based browser with extension developer mode support).

1. Open `chrome://extensions/`
2. Enable **Developer mode** (toggle, top-right corner)
3. Click **Load unpacked**
4. Select the `ZerodhaPnL_Downloader` folder (the one containing `manifest.json`)
5. The extension icon will appear in the Chrome toolbar

---

## User Guide

### Step 1 — Navigate to the P&L Page

Log in to Zerodha Console and go to:
```
https://console.zerodha.com/reports/pnl
```
The extension only activates on this URL. The popup will show an error if you try to run it from any other page.

### Step 2 — Open the Extension Popup

Click the extension icon in the Chrome toolbar to open the popup window.

### Step 3 — Set Date Range

- **Start Date**: The first date to fetch (inclusive)
- **End Date**: The last date to fetch (inclusive)

Both dates are required. The date range can span weeks or months — the extension loops through every calendar day in the range.

### Step 4 — Fetch P&L Data

Click **Fetch P&L**. The extension will:

- Immediately take control of the P&L page
- Loop through each day from Start to End
- Show live progress: `Processing DD/MM/YYYY (X/Y)...`

**Do not navigate away from the P&L page while fetching is in progress.** Keep the browser tab open. The popup can be closed — the content script continues running in the background.

### Step 5 — Download CSV

Once fetching completes (status shows "Done!"), click **Download CSV**. You will be prompted to choose where to save `Zerodha_PnL.csv`.

The CSV always contains **all accumulated records** from storage, not just the most recent run. You can fetch multiple date ranges over time and download one combined file.

### Clear Data

Click the **✕** button to wipe all stored records from `chrome.storage.local`. This resets the accumulated data so the next download starts fresh. A confirmation prompt appears before clearing.

### Record Count

The bottom of the popup always shows how many records are currently stored (e.g., `47 records stored`). This updates automatically after each fetch completes.

---

## CSV Output Format

The exported file is named `Zerodha_PnL.csv`. Columns:

| Column | Description |
|--------|-------------|
| Date | Format: `DD/MM/YYYY` |
| Count of Instruments Traded | Number of rows in the P&L table for that day |
| Total Quantity of Trade | Sum of the Qty column across all table rows |
| Realised P&L | Gross realised profit/loss |
| Charges and Taxes | Brokerage, STT, GST, stamp duty, etc. |
| Other Credits and Debits | Dividend, interest, or other adjustments |
| Net Realised P&L | Realised P&L minus Charges & Taxes |
| Unrealised P&L | Mark-to-market value of open positions |
| Avg Buy Price | Weighted average buy price across all instruments (`Sum(Buy Value) / Sum(Buy Qty)`) |
| Avg Sell Price | Weighted average sell price across all instruments (`Sum(Sell Value) / Sum(Sell Qty)`) |

Numeric values are stored as plain numbers (no `₹` symbol, no commas). Values that the page displays as `10.2k` are resolved to their full numeric value (e.g., `10234.56`) via the `data-balloon` attribute.

Weekend and holiday dates are included with all-zero values if no data is found on the page.

Rows are sorted by date ascending. If you fetch the same date range twice, existing rows are overwritten (dedup by date) — no duplicates are created.

---

## How Storage Works

Data is stored in `chrome.storage.local` under the key `pnlData` as a JSON array of row objects. There is no file-based append — the browser has no API to append to an existing download file. Instead:

- Each run merges its results into the stored array (dedup by `date`)
- Clicking **Download CSV** exports the entire stored array sorted by date
- Clicking **✕** clears the array

This means you can:
- Fetch January, then fetch February separately, then download both together
- Re-fetch a date range to update specific days without losing other data

---

## Project Structure

```
ZerodhaPnL_Downloader/
├── manifest.json        Chrome MV3 manifest
├── popup.html           Extension popup UI
├── popup.js             Popup controller: fetch trigger, download, clear, progress display
├── content.js           Page automation: filter setting, date navigation, data extraction
├── background.js        Service worker: CSV generation and chrome.downloads trigger
└── README.md            This file
```

---

## Technical Architecture

### Flow Diagram

```
User clicks "Fetch P&L"
        │
        ▼
popup.js  ──sendMessage(fetchPnL)──▶  content.js
                                            │
                                    setFilters() once
                                            │
                                     ┌──── loop(dates) ────┐
                                     │                      │
                              setDateRange(dateStr)   extractData()
                              (calendar UI clicks)          │
                                     │                      │
                              click btn-blue          results.push(data)
                              await 3s load                 │
                                     └──────────────────────┘
                                            │
                                   chrome.storage.local
                                     merge + save
                                            │
                         sendMessage(progress, state='complete')
                                            │
                                            ▼
                                       popup.js
                                  (if still open)
                                  updates status UI
```

### Component Responsibilities

**`content.js`** — all page interaction:
- `setFilters()`: sets Segment and View dropdowns once at the start
- `setDateRange(dateStr)`: opens the Vue datepicker, navigates to the correct month, clicks the date cell twice (start + end), clicks Apply inside the calendar, then clicks the page-level Apply button
- `extractData()`: reads summary values from `h1[data-balloon]` elements and counts table rows/qty
- `startFetching()`: orchestrates the loop, manages `isRunning` flag, merges into storage
- Sends `chrome.runtime.sendMessage({ action: 'progress', ... })` after each date and on completion

**`popup.js`** — UI controller:
- On open: reads `chrome.storage.local` to show stored record count
- Fetch button: validates inputs, queries active tab URL, sends `fetchPnL` message to content script
- Receives `progress` messages from content script (while popup is open) to update status
- Download CSV button: reads storage, sends `saveToCsv` to background
- Clear button: removes `pnlData` from storage after confirmation

**`background.js`** — service worker:
- Receives `saveToCsv` with full data array
- Generates CSV string (headers + rows)
- Triggers `chrome.downloads.download` with `saveAs: true`

### Data Model (per row)

```json
{
  "date": "15/01/2025",
  "tradeCount": 12,
  "totalQuantity": 300,
  "realizedPnL": 4250.75,
  "chargesAndTaxes": -312.40,
  "otherCreditsDebits": 0,
  "netRealisedPnL": 3938.35,
  "unrealisedPnL": 0,
  "avgBuyPrice": 87.32,
  "avgSellPrice": 91.15
}
```

---

## Key Implementation Details

### How the Date Input Is Set

The date picker is a **Vue.js `vue2-datepicker` (mx-datepicker) component**. The text input (`<input class="mx-input">`) has a native `input` event handler that parses the range string and updates the component's internal state. The correct range format is:

```
YYYY-MM-DD ~ YYYY-MM-DD
```

Setting the value via the `HTMLInputElement` prototype setter (bypassing any Vue-level interception) then dispatching a native `input` event triggers the picker's `handleInputDate` method, which reads `event.target.value`, splits on ` ~ `, parses both dates, and updates `currentValue`.

**Why not calendar cell clicking?**

Calendar cell clicking was tried first but has a fundamental problem in range mode: in `vue2-datepicker`, clicking the same cell *twice* (to set start = end = same date) causes the second click to be treated as a *new FROM selection* rather than confirming TO. The picker restarts selection, and clicking Apply commits `FROM=dateStr, TO=previous-end-date` — exactly the wrong behavior. The native input setter approach avoids this entirely.

### Why Native Setter for Dropdowns

Zerodha's console uses Vue.js v-model on the `<select>` elements. Vue intercepts `.value` with a reactive setter. Setting `selectedIndex` directly or assigning to `.value` bypasses Vue's setter, so the component's bound data property never updates.

The fix:
```js
const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
setter.call(select, optionValue);
select.dispatchEvent(new Event('input', { bubbles: true }));
select.dispatchEvent(new Event('change', { bubbles: true }));
```

This calls the native DOM setter (bypassing Vue's override), then dispatches the events that Vue's `v-model` listener is watching.

### Two Apply Buttons

There are two separate Apply buttons on the page:

1. **Calendar popup Apply** (`.mx-apply` / `.mx-datepicker-btn-confirm`): closes the date picker and updates the input field with the selected range. This is inside the calendar popup overlay.
2. **Page-level Apply** (`button.btn-blue`): submits the filter form and triggers the AJAX data fetch. This is the blue button below the filter controls.

Both must be clicked, in order, for the data to refresh.

### `data-balloon` for Full Precision Values

Zerodha's console abbreviates large values in the display (e.g., `10.2k`). The full numeric value is stored in the `data-balloon` attribute on the `<h1>` elements. The extractor reads `data-balloon` first, falling back to `textContent`:
```js
h1.getAttribute('data-balloon') || h1.textContent
```

### `isRunning` Guard

The content script maintains a module-level `isRunning` flag. If the popup sends a `fetchPnL` message while a loop is in progress, the message is rejected with an explanatory error. This prevents duplicate parallel runs if the user reopens the popup mid-fetch and clicks again.

---

## Known Limitations

- **Weekends and public holidays** return all-zero values (the table is empty). These rows are still written to the CSV.
- **If the page is refreshed or navigated away** while fetching is in progress, the content script dies. Partial results up to that point are saved in storage; re-running the same date range will overwrite the already-fetched dates.
- **The popup does not show live progress if closed and reopened** mid-run. The run continues in the background; when the popup reopens after the run finishes, the updated record count will appear.
- **Large date ranges** (e.g., a full year = 365 iterations × ~4 seconds each ≈ 25 minutes) require the browser tab to stay open and uninterrupted.
- **Session expiry**: if the Zerodha Console session expires during a long run, the page may redirect to the login screen and the content script will stop extracting meaningful data. Log in and re-run the remaining range.

---

## Troubleshooting

**"Please open https://console.zerodha.com/reports/pnl first"**
The active browser tab is not on the correct URL. Switch to the P&L tab and try again.

**"Error: Could not establish connection"**
The content script is not injected into the page yet. Try reloading the P&L tab, then clicking Fetch again.

**"Already running"**
A previous fetch is still in progress in the background. Wait for it to finish (watch the tab — the page date filter will keep changing). You can also reload the tab to abort.

**Dates show all zeros but you expected data**
Check that the Segment and View dropdowns were correctly set on the page. If Vue reactivity failed for the dropdowns, the page may have fetched data for the wrong segment. Reload the page and try again.

**Calendar navigation stuck / date not found**
If a target date is in the far past, the calendar navigation loop runs up to 48 month-steps. If the date is genuinely unavailable in the picker (disabled cell), the date is skipped and zeros are written. Dates more than 3 years in the past may not be supported by the Zerodha Console.

**CSV has `0` for Realised P&L on all rows**
The `h1` element structure or label text on the page may have changed in a Zerodha update. Inspect the page's `.four.columns` and `.three.columns` elements and verify the label text matches the keys in `fieldMap` inside `extractData()` in `content.js`.
