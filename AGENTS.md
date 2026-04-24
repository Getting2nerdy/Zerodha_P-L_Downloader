# ZerodhaPnL_Downloader

## Project Overview

Python-based automation to fetch P&L data from Zerodha Console and save to CSV.

## Project Structure

```
ZerodhaPnL_Downloader/
├── python/           # Python implementation (Selenium)
│   ├── zerodha_pnl.py
│   └── requirements.txt
└── AGENTS.md
```

## Requirements

- Python 3.x
- Selenium: `pip install selenium`
- Chrome browser

## Usage

```bash
cd python
pip install -r requirements.txt
python zerodha_pnl.py --start-date 2026-04-01 --end-date 2026-04-10
```

## Features

- Set Segment = Futures & Options
- Set View = Combined
- Loop through date range
- Extract: Trade Count, Total Qty, Realised P&L, Charges, Net P&L, Unrealised P&L
- Save to CSV

## Actions Log

- 2026-04-20: Created Python implementation with Selenium
- 2026-04-20: Moved to python/ subfolder