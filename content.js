// content.js — Zerodha P&L page automation

const delay = ms => new Promise(r => setTimeout(r, ms));

async function waitForEl(selector, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const el = document.querySelector(selector);
    if (el) return el;
    await delay(150);
  }
  return null;
}

function parseNumber(value) {
  if (!value || value === '-' || value === '–' || value === '') return 0;
  value = value.toString().replace(/[₹,\s]/g, '').trim();
  const kMatch = value.match(/([\d.]+)k/i);
  if (kMatch) return parseFloat(kMatch[1]) * 1000;
  const sign = value.startsWith('-') ? -1 : 1;
  const num = parseFloat(value.replace(/[+-]/g, ''));
  return isNaN(num) ? 0 : num * sign;
}

function extractData() {
  const result = {
    tradeCount: 0, totalQuantity: 0,
    realizedPnL: 0, chargesAndTaxes: 0,
    otherCreditsDebits: 0, netRealisedPnL: 0, unrealisedPnL: 0
  };

  // Find P&L values by looking at all h1 elements with data-balloon
  const allH1s = document.querySelectorAll('h1[data-balloon]');
  sendProgress(`Found ${allH1s.length} h1 elements with data-balloon`);
  
  let idx = 0;
  for (const h1 of allH1s) {
    idx++;
    const column = h1.closest('.four.columns, .three.columns, .two.columns');
    const label = column?.querySelector('label');
    const labelText = label ? label.textContent.toLowerCase().replace(/\s+/g, ' ').trim() : '';
    const value = h1.getAttribute('data-balloon');
    
    sendProgress(`[${idx}] label="${labelText}" value="${value}"`);
    
    // Check for partial matches too
    const txt = labelText;
    if (txt.includes('realised') && !txt.includes('net')) {
      result.realizedPnL = parseNumber(value);
      sendProgress(`-> realizedPnL set to ${result.realizedPnL}`);
    } else if (txt.includes('charge') || txt.includes('tax')) {
      result.chargesAndTaxes = parseNumber(value);
      sendProgress(`-> charges set to ${result.chargesAndTaxes}`);
    } else if (txt.includes('other') || txt.includes('credit')) {
      sendProgress(`-> other credits raw="${value}" parsed=${parseNumber(value)}`);
      result.otherCreditsDebits = parseNumber(value);
    } else if (txt.includes('net realised')) {
      result.netRealisedPnL = parseNumber(value);
      sendProgress(`-> netRealisedPnL set to ${result.netRealisedPnL}`);
    } else if (txt.includes('unreal')) {
      result.unrealisedPnL = parseNumber(value);
      sendProgress(`-> unrealisedPnL set to ${result.unrealisedPnL}`);
    }
  }

  const table = document.getElementById('pnl_table');
  if (table) {
    const rows = table.querySelectorAll('tbody tr');
    result.tradeCount = rows.length;
    let qty = 0, totalBuyValue = 0, totalBuyQty = 0, totalSellValue = 0, totalSellQty = 0;
    for (const row of rows) {
      const cells = row.querySelectorAll('td');
      // col 1: Qty  col 2: Buy avg  col 3: Buy value  col 4: Sell avg  col 5: Sell value
      if (cells[1]) {
        const n = parseInt(cells[1].textContent.replace(/,/g, ''), 10);
        if (!isNaN(n)) qty += n;
      }
      if (cells[2] && cells[3]) {
        const buyAvg = parseNumber(cells[2].textContent);
        const buyVal = parseNumber(cells[3].textContent);
        totalBuyValue += buyVal;
        if (buyAvg > 0) totalBuyQty += buyVal / buyAvg;
      }
      if (cells[4] && cells[5]) {
        const sellAvg = parseNumber(cells[4].textContent);
        const sellVal = parseNumber(cells[5].textContent);
        totalSellValue += sellVal;
        if (sellAvg > 0) totalSellQty += sellVal / sellAvg;
      }
    }
    result.totalQuantity = qty;
    result.avgBuyPrice  = totalBuyQty  > 0 ? totalBuyValue  / totalBuyQty  : 0;
    result.avgSellPrice = totalSellQty > 0 ? totalSellValue / totalSellQty : 0;
  }

  return result;
}

// Set select value in a way Vue.js reactivity picks up
function setSelectNative(select, value) {
  if (!select) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(select, value);
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

async function setFilters() {
  const selects = document.querySelectorAll('select');

  // Segment → Futures & Options
  if (selects[0]) {
    const opt = Array.from(selects[0].options).find(o =>
      o.text.toLowerCase().includes('futures') || o.text.toLowerCase().includes('option'));
    if (opt) { setSelectNative(selects[0], opt.value); await delay(400); }
  }

  // View → Combined
  if (selects[1]) {
    const opt = Array.from(selects[1].options).find(o =>
      o.text.toLowerCase().includes('combined'));
    if (opt) { setSelectNative(selects[1], opt.value); await delay(400); }
  }
}

// Parse the month/year from a visible calendar panel header.
// The calendar shows abbreviated month names ("Apr", "Jan") not full names,
// so we match against both full and abbreviated forms.
function getCalendarMonth(calPanel) {
  const MONTHS_FULL = ['january','february','march','april','may','june',
                       'july','august','september','october','november','december'];
  const MONTHS_ABBR = ['jan','feb','mar','apr','may','jun',
                       'jul','aug','sep','oct','nov','dec'];
  let month = -1, year = -1;
  const calHeader = calPanel.querySelector('.mx-calendar-header');
  if (!calHeader) return { year, month };

  const monthEl = calHeader.querySelector('.mx-current-month');
  if (monthEl) {
    const t = monthEl.textContent.trim().toLowerCase();
    month = MONTHS_FULL.indexOf(t);
    if (month === -1) month = MONTHS_ABBR.indexOf(t);
    // Handle partial matches (e.g. locale-specific abbreviations)
    if (month === -1) {
      for (let i = 0; i < MONTHS_ABBR.length; i++) {
        if (t.startsWith(MONTHS_ABBR[i])) { month = i; break; }
      }
    }
  }
  const yearEl = calHeader.querySelector('.mx-current-year');
  if (yearEl) {
    const m = yearEl.textContent.trim().match(/\d{4}/);
    if (m) year = parseInt(m[0]);
  }
  return { year, month };
}

// Click the single-month prev or next arrow in a calendar panel.
// Tries class-based selectors first, then falls back to text content matching
// covering the various characters Zerodha/vue2-datepicker may use.
function clickMonthNav(calPanel, forward) {
  const header = calPanel.querySelector('.mx-calendar-header');
  if (!header) return false;

  if (forward) {
    // Class-based (most reliable)
    const btn = header.querySelector('.next-icon-btn, .mx-next-btn, [class*="next-icon"]');
    if (btn) { btn.click(); return true; }
    // Text-based: single arrow chars only (skip double «» which are year nav)
    const NEXT_CHARS = ['›', '>', '›'];
    for (const el of header.querySelectorAll('a, button, i')) {
      if (NEXT_CHARS.includes(el.textContent.trim())) { el.click(); return true; }
    }
  } else {
    const btn = header.querySelector('.prev-icon-btn, .mx-prev-btn, [class*="prev-icon"]');
    if (btn) { btn.click(); return true; }
    const PREV_CHARS = ['‹', '<', '‹'];
    for (const el of header.querySelectorAll('a, button, i')) {
      if (PREV_CHARS.includes(el.textContent.trim())) { el.click(); return true; }
    }
  }
  return false;
}

// Find a day cell by its numeric day text within a calendar panel.
// The screenshot confirms cells are <td class="cell cur-month"> with text "17".
// There is no title="YYYY-MM-DD" attribute on cells.
function findDayCell(calPanel, dateStr) {
  const day = String(parseInt(dateStr.split('-')[2], 10)); // "1" not "01"
  // cur-month cells belong to the displayed month; exclude last-month / next-month overflow
  const candidates = calPanel.querySelectorAll(
    'td.cell.cur-month, td.cell.default, td.cell.normal'
  );
  for (const td of candidates) {
    if (
      td.textContent.trim() === day &&
      !td.classList.contains('disabled') &&
      !td.classList.contains('last-month') &&
      !td.classList.contains('next-month')
    ) return td;
  }
  return null;
}

async function navigateCalToMonth(calPanel, tYear, tMonth, label) {
  // Stop condition is ONLY the month/year match (diff === 0).
  // Never use findDayCell here — every month contains the target day number,
  // so it would break the loop one or more months too early.
  for (let i = 0; i < 24; i++) {
    const { year, month } = getCalendarMonth(calPanel);
    sendProgress(`${label}: showing ${month+1}/${year}, want ${tMonth+1}/${tYear}`);

    if (year === -1 || month === -1) {
      sendProgress(`${label}: cannot parse header — aborting nav`);
      break;
    }
    const diff = (tYear - year) * 12 + (tMonth - month);
    if (diff === 0) break;                          // correct month reached
    const moved = clickMonthNav(calPanel, diff > 0);
    if (!moved) { sendProgress(`${label}: arrow not found`); break; }
    await delay(350);
  }
}

async function setDateRange(dateStr) {
  // Close any already-open calendar
  if (document.querySelector('.mx-datepicker-popup')) {
    document.body.click();
    await delay(300);
  }

  const input = document.querySelector('.mx-input');
  if (!input) return false;

  input.click();
  await delay(700);

  const popup = await waitForEl('.mx-datepicker-popup', 3000);
  if (!popup) {
    sendProgress('Calendar popup did not open');
    return false;
  }
  await delay(200);

  // --- Set range via native input setter ---
  // Clicking the same calendar panel twice always sets FROM (left panel) and
  // never sets TO, because vue2-datepicker's left-panel handler clears TO on
  // every click. The reliable alternative is to write the range string directly
  // into the input using the HTMLInputElement prototype setter (bypassing Vue's
  // override), then dispatch 'input' to trigger the picker's handleInputDate
  // listener, which parses "YYYY-MM-DD ~ YYYY-MM-DD" and updates currentValue.
  const rangeStr = `${dateStr} ~ ${dateStr}`;
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  nativeSetter.call(input, rangeStr);
  input.dispatchEvent(new Event('input',  { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  sendProgress(`Input set to: ${rangeStr}`);
  await delay(400);

  // --- Click Apply inside the popup to commit the range Vue parsed above ---
  const applyBtn = popup.querySelector('.mx-datepicker-btn-confirm, .mx-apply') ||
    Array.from(popup.querySelectorAll('button'))
      .find(b => /^(ok|apply)$/i.test(b.textContent.trim()));
  if (applyBtn) {
    applyBtn.click();
    await delay(400);
    sendProgress('Popup Apply clicked');
  } else {
    sendProgress('Popup Apply not found — closing popup');
    document.body.click();
    await delay(200);
  }

  return true;
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
}

function sendProgress(message, state = 'running', count = 0) {
  chrome.runtime.sendMessage({ action: 'progress', message, state, count }).catch(() => {});
}

let isRunning = false;

async function startFetching(startDate, endDate) {
  if (isRunning) return;
  isRunning = true;

  await setFilters();
  await delay(600);

  const cur = new Date(startDate);
  const end = new Date(endDate);
  const results = [];
  const total = Math.round((end - cur) / 86400000) + 1;

  while (cur <= end) {
    const dateStr = cur.toISOString().split('T')[0]; // YYYY-MM-DD
    const displayDate = formatDate(dateStr);
    const processed = results.length + 1;

    sendProgress(`Processing ${displayDate} (${processed}/${total})...`);

    const ok = await setDateRange(dateStr);
    await delay(400);

    if (ok) {
      // Submit the page filter form
      const applyBtn = document.querySelector('button.btn-blue') ||
        Array.from(document.querySelectorAll('button'))
          .find(b => b.textContent.trim().toLowerCase() === 'apply');
      if (applyBtn) {
        applyBtn.click();
        await delay(3000); // wait for AJAX data load
      } else {
        await delay(2000);
      }
    }

    const data = extractData();
    data.date = displayDate;
    results.push(data);

    cur.setDate(cur.getDate() + 1);
  }

  isRunning = false;

  // Merge into storage (dedup by date, sort ascending)
  chrome.storage.local.get(['pnlData'], stored => {
    const map = {};
    for (const r of (stored.pnlData || [])) map[r.date] = r;
    for (const r of results) map[r.date] = r;

    const merged = Object.values(map).sort((a, b) => {
      // "DD/MM/YYYY" → Date comparison
      const parse = s => { const [d,m,y] = s.split('/'); return new Date(`${y}-${m}-${d}`); };
      return parse(a.date) - parse(b.date);
    });

    chrome.storage.local.set({ pnlData: merged }, () => {
      sendProgress(
        `Done! ${results.length} days fetched. ${merged.length} total records in storage.`,
        'complete', merged.length
      );
    });
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'fetchPnL') {
    if (isRunning) {
      sendResponse({ success: false, error: 'Already running — wait for current fetch to finish.' });
      return true;
    }
    startFetching(msg.startDate, msg.endDate)
      .catch(err => {
        isRunning = false;
        sendProgress('Error: ' + err.message, 'error', 0);
      });
    sendResponse({ success: true });
    return true;
  }
});
