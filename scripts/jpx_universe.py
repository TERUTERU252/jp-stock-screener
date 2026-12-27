"""Read the official monthly JPX listing workbook (domestic ordinary shares)."""
import argparse
import io
import json
import re
import unicodedata
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen

import openpyxl
import xlrd

PAGE = 'https://www.jpx.co.jp/markets/statistics-equities/misc/01.html'
MARKETS = {f'{name}（内国株式）': name for name in ('プライム', 'スタンダード', 'グロース')}

class WorkbookLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []
    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            href = dict(attrs).get('href') or ''
            url = urljoin(PAGE, href)
            if urlparse(url).hostname == 'www.jpx.co.jp' and re.search(r'/data_j\.xlsx?$', urlparse(url).path):
                self.urls.append(url)

def parse_rows(rows):
    headers = next(iter(rows))
    positions = {key: headers.index(key) for key in ('日付','コード','銘柄名','市場・商品区分','33業種区分')}
    entries = {}
    dates = set()
    for row in rows:
        market = MARKETS.get(row[positions['市場・商品区分']])
        if not market:
            continue
        val = row[positions['コード']]
        code = str(int(val)) if isinstance(val, (int,float)) and int(val) == val else str(val)
        code = unicodedata.normalize('NFKC', code).strip().upper()
        # JPX includes five-character preferred/class shares in domestic markets.
        if re.fullmatch(r'[0-9A-Z]{5}', code):
            continue
        if not re.fullmatch(r'[0-9A-Z]{4}', code):
            raise ValueError(f'Invalid code: {code}')
        name = str(row[positions['銘柄名']]).strip()
        sector = str(row[positions['33業種区分']]).strip()
        if not name or code in entries:
            raise ValueError(f'Missing company name or duplicate code: {code}')
        dates.add(str(int(row[positions['日付']])))
        entries[code] = [code, name, market, sector]
    if len(dates) != 1 or not entries:
        raise ValueError('Missing or inconsistent JPX reference date')
    date = dates.pop()
    return {'universeDate': f'{date[:4]}-{date[4:6]}-{date[6:]}', 'entries': list(entries.values())}

def read_workbook(content):
    if content.startswith(b'PK'):
        book = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        try:
            return parse_rows(iter(book.active.values))
        finally:
            book.close()
    book = xlrd.open_workbook(file_contents=content)
    sheet = book.sheet_by_index(0)
    return parse_rows(iter(sheet.row_values(i) for i in range(sheet.nrows)))

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--file', help='Optional downloaded JPX workbook for a reproducible run')
    args = parser.parse_args()
    if args.file:
        with open(args.file, 'rb') as f:
            data = read_workbook(f.read())
    else:
        with urlopen(PAGE, timeout=45) as response:
            links = WorkbookLinks()
            links.feed(response.read().decode('utf-8'))
        if not links.urls:
            raise ValueError('Official Japanese listing workbook not found')
        with urlopen(links.urls[0], timeout=45) as response:
            data = read_workbook(response.read())
    if len(data['entries']) < 3000:
        raise ValueError('JPX master unexpectedly small; refuse to replace full snapshot')
    print(json.dumps(data, ensure_ascii=False))

if __name__ == '__main__':
    main()
