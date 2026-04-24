function arrayToCsv(data) {
  const headers = [
    'Date', 'Count of Instruments Traded', 'Total Quantity of Trade',
    'Realised P&L', 'Charges and Taxes', 'Other Credits and Debits',
    'Net Realised P&L', 'Unrealised P&L', 'Avg Buy Price', 'Avg Sell Price'
  ];
  const rows = data.map(row => [
    row.date,
    row.tradeCount,
    row.totalQuantity,
    row.realizedPnL,
    row.chargesAndTaxes,
    row.otherCreditsDebits,
    row.netRealisedPnL,
    row.unrealisedPnL,
    (row.avgBuyPrice  ?? 0).toFixed(2),
    (row.avgSellPrice ?? 0).toFixed(2)
  ].join(','));
  return headers.join(',') + '\n' + rows.join('\n');
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'saveToCsv') {
    const csv = arrayToCsv(msg.data);
    const url = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    chrome.downloads.download({ url, filename: 'Zerodha_PnL.csv', saveAs: true }, id => {
      if (chrome.runtime.lastError) console.error('Download error:', chrome.runtime.lastError.message);
      else console.log('Download started, id:', id);
    });
    sendResponse({ success: true });
    return true;
  }
});
