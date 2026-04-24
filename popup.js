const fetchBtn    = document.getElementById('fetchBtn');
const downloadBtn = document.getElementById('downloadBtn');
const clearBtn    = document.getElementById('clearBtn');
const statusEl    = document.getElementById('status');
const storageInfo = document.getElementById('storageInfo');

function setStatus(msg, type) {
  statusEl.textContent = msg;
  statusEl.className = type;
}

function updateStorageInfo(count) {
  storageInfo.textContent = count > 0 ? `${count} records stored` : 'No data stored yet';
  downloadBtn.disabled = count === 0;
}

// Show stored record count when popup opens
chrome.storage.local.get(['pnlData'], data => {
  updateStorageInfo((data.pnlData || []).length);
});

// Receive progress updates from content script while popup is open
chrome.runtime.onMessage.addListener(msg => {
  if (msg.action !== 'progress') return;
  if (msg.state === 'complete') {
    setStatus(msg.message, 'success');
    fetchBtn.disabled = false;
    updateStorageInfo(msg.count);
  } else if (msg.state === 'error') {
    setStatus(msg.message, 'error');
    fetchBtn.disabled = false;
  } else {
    setStatus(msg.message, 'running');
  }
});

fetchBtn.addEventListener('click', async () => {
  const startDate = document.getElementById('startDate').value;
  const endDate   = document.getElementById('endDate').value;

  if (!startDate || !endDate) {
    setStatus('Please select both start and end dates.', 'error');
    return;
  }
  if (startDate > endDate) {
    setStatus('Start date must be before end date.', 'error');
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url.includes('console.zerodha.com/reports/pnl')) {
    setStatus('Please open https://console.zerodha.com/reports/pnl first.', 'error');
    return;
  }

  fetchBtn.disabled = true;
  setStatus('Starting…', 'running');

  try {
    const response = await chrome.tabs.sendMessage(tab.id, {
      action: 'fetchPnL', startDate, endDate
    });
    if (!response || !response.success) {
      setStatus(response?.error || 'Failed to start.', 'error');
      fetchBtn.disabled = false;
    }
    // If success: progress messages will update the status while popup stays open
  } catch (e) {
    setStatus('Error: ' + e.message + ' — reload the page and try again.', 'error');
    fetchBtn.disabled = false;
  }
});

downloadBtn.addEventListener('click', () => {
  chrome.storage.local.get(['pnlData'], data => {
    if (!data.pnlData || data.pnlData.length === 0) {
      setStatus('No data to download.', 'error');
      return;
    }
    chrome.runtime.sendMessage({ action: 'saveToCsv', data: data.pnlData });
    setStatus(`Downloading ${data.pnlData.length} records…`, 'success');
  });
});

clearBtn.addEventListener('click', () => {
  if (!confirm('Clear all stored P&L data?')) return;
  chrome.storage.local.remove(['pnlData'], () => {
    updateStorageInfo(0);
    setStatus('Stored data cleared.', 'success');
  });
});

