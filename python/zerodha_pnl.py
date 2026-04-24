"""
Zerodha P&L Data Fetcher
Usage: python zerodha_pnl.py --start-date 2026-04-01 --end-date 2026-04-10
"""

import csv
import argparse
from datetime import datetime, timedelta
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.keys import Keys
import time

def parse_number(value):
    """Parse money values like '2.29k', '4.45k', '-2,156.83'"""
    if not value:
        return 0
    
    value = value.strip().replace('₹', '').replace(',', '')
    
    # Handle k suffix
    if value.lower().endswith('k'):
        num = float(value[:-1]) * 1000
        return num
    
    # Handle +/-
    sign = 1
    if value.startswith('-'):
        sign = -1
        value = value[1:]
    elif value.startswith('+'):
        value = value[1:]
    
    try:
        return float(value) * sign
    except:
        return 0

def setup_driver():
    """Setup Chrome driver"""
    options = Options()
    options.add_argument('--start-maximized')
    options.add_argument('--disable-extensions')
    driver = webdriver.Chrome(options=options)
    return driver

def login_and_navigate(driver):
    """Navigate to P&L page and handle login if needed"""
    driver.get('https://console.zerodha.com/reports/pnl')
    
    # Wait for page to load
    WebDriverWait(driver, 30).until(
        EC.presence_of_element_located((By.CSS_SELECTOR, 'input[name="date"]'))
    )
    print("Page loaded")

def set_filters(driver):
    """Set Segment to F&O and View to Combined"""
    selects = driver.find_elements(By.CSS_SELECTOR, 'select')
    
    # Segment dropdown (first select) - Futures & Options
    if len(selects) > 0:
        selects[0].send_keys('Futures & Options')
        print("Set Segment: Futures & Options")
    
    # View dropdown (second select) - Combined
    if len(selects) > 1:
        selects[1].send_keys('Combined')
        print("Set View: Combined")
    
    time.sleep(0.5)

def set_date_and_fetch(driver, date_str):
    """Set date range to single day and fetch data"""
    date_input = driver.find_element(By.CSS_SELECTOR, '.mx-input')
    
    # Clear and set date in format YYYY-MM-DD ~ YYYY-MM-DD
    date_value = f"{date_str} ~ {date_str}"
    date_input.clear()
    date_input.send_keys(date_value)
    date_input.send_keys(Keys.TAB)
    
    print(f"Set date: {date_value}")
    time.sleep(0.5)
    
    # Click Apply button in calendar popup
    try:
        apply_btn = driver.find_element(By.CSS_SELECTOR, '.mx-apply')
        apply_btn.click()
        print("Clicked .mx-apply")
    except:
        # Try blue apply button
        apply_btn = driver.find_element(By.CSS_SELECTOR, 'button.btn-blue')
        apply_btn.click()
        print("Clicked blue Apply")
    
    # Wait for data to load
    time.sleep(3)

def extract_data(driver, date_display):
    """Extract P&L data from the page"""
    result = {
        'date': date_display,
        'tradeCount': 0,
        'totalQuantity': 0,
        'realizedPnL': 0,
        'chargesAndTaxes': 0,
        'otherCreditsDebits': 0,
        'netRealisedPnL': 0,
        'unrealisedPnL': 0
    }
    
    # Find elements by structure
    columns = driver.find_elements(By.CSS_SELECTOR, '.four.columns, .three.columns, .two.columns')
    
    for col in columns:
        label = col.find_element(By.TAG_NAME, 'label')
        label_text = label.text.lower()
        h1 = col.find_element(By.TAG_NAME, 'h1')
        value = h1.get_attribute('data-balloon') or h1.text
        
        if 'realised p&l' in label_text and 'net' not in label_text:
            result['realizedPnL'] = parse_number(value)
        elif 'charges' in label_text or 'taxes' in label_text:
            result['chargesAndTaxes'] = parse_number(value)
        elif 'other credit' in label_text:
            result['otherCreditsDebits'] = parse_number(value)
        elif 'net realised' in label_text:
            result['netRealisedPnL'] = parse_number(value)
        elif 'unrealised' in label_text:
            result['unrealisedPnL'] = parse_number(value)
    
    # Table data
    try:
        table = driver.find_element(By.ID, 'pnl_table')
        rows = table.find_elements(By.CSS_SELECTOR, 'tbody tr')
        result['tradeCount'] = len(rows)
        
        total_qty = 0
        for row in rows:
            cells = row.find_elements(By.TAG_NAME, 'td')
            if len(cells) >= 2:
                qty_text = cells[1].text.replace(',', '')
                try:
                    total_qty += int(qty_text)
                except:
                    pass
        result['totalQuantity'] = total_qty
    except:
        pass
    
    return result

def format_date_display(date_str):
    """Convert YYYY-MM-DD to DD/MM/YYYY"""
    dt = datetime.strptime(date_str, '%Y-%m-%d')
    return dt.strftime('%d/%m/%Y')

def save_to_csv(data_list, filename='zerodha_pnl.csv'):
    """Save data to CSV"""
    headers = ['Date', 'Total Count of Trades', 'Total Quantity of Trade', 
              'Realised P&L', 'Charges and Taxes', 'Other credits and debits',
              'Net Realised P&L', 'Unrealised P&L']
    
    file_exists = False
    try:
        with open(filename, 'r') as f:
            file_exists = True
    except:
        file_exists = False
    
    with open(filename, 'a', newline='') as f:
        writer = csv.writer(f)
        if not file_exists:
            writer.writerow(headers)
        for data in data_list:
            writer.writerow([
                data['date'],
                data['tradeCount'],
                data['totalQuantity'],
                data['realizedPnL'],
                data['chargesAndTaxes'],
                data['otherCreditsDebits'],
                data['netRealisedPnL'],
                data['unrealisedPnL']
            ])
    
    print(f"Saved {len(data_list)} rows to {filename}")

def main():
    parser = argparse.ArgumentParser(description='Fetch Zerodha P&L data')
    parser.add_argument('--start-date', required=True, help='Start date (YYYY-MM-DD)')
    parser.add_argument('--end-date', required=True, help='End date (YYYY-MM-DD)')
    parser.add_argument('--output', default='zerodha_pnl.csv', help='Output CSV file')
    args = parser.parse_args()
    
    driver = setup_driver()
    
    try:
        print("Navigating to Zerodha Console P&L page...")
        login_and_navigate(driver)
        
        print("Setting filters...")
        set_filters(driver)
        
        # Iterate through dates
        results = []
        current = datetime.strptime(args.start_date, '%Y-%m-%d')
        end = datetime.strptime(args.end_date, '%Y-%m-%d')
        
        while current <= end:
            date_str = current.strftime('%Y-%m-%d')
            display_date = format_date_display(date_str)
            
            print(f"\nFetching: {display_date}")
            set_date_and_fetch(driver, date_str)
            
            data = extract_data(driver, display_date)
            print(f"  Trades: {data['tradeCount']}, Qty: {data['totalQuantity']}")
            print(f"  Realised: {data['realizedPnL']}, Net: {data['netRealisedPnL']}")
            
            results.append(data)
            
            current += timedelta(days=1)
        
        save_to_csv(results, args.output)
        print(f"\nDone! Data saved to {args.output}")
        
    finally:
        driver.quit()

if __name__ == '__main__':
    main()