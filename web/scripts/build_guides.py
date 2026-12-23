"""
Buat ulang file PDF panduan pengguna (public/panduan/panduan-<peran>.pdf) dari halaman /panduan/<peran>.

Pemakaian (sekali setiap isi panduan di src/guides/*.md diubah):
  pip install playwright && python -m playwright install chromium
  npm run build && npx vite preview --port 4173 &
  python scripts/build_guides.py            # atau: python scripts/build_guides.py http://localhost:4173
"""
import asyncio
import pathlib
import sys

from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'panduan'
ROLES = ['pemain', 'mitra', 'kasir', 'admin']
FOOTER = ('<div style="width:100%;font-size:8px;color:#8090AE;padding:0 14mm;display:flex;justify-content:space-between">'
          '<span>FutsalYuk · Panduan pengguna</span><span>Hal. <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>')


async def main():
    async with async_playwright() as p:
        launch = {'args': ['--no-sandbox']}
        chrome = pathlib.Path('/usr/bin/google-chrome')
        if chrome.exists():
            launch['executable_path'] = str(chrome)
        browser = await p.chromium.launch(**launch)
        page = await browser.new_page()
        for role in ROLES:
            await page.goto(f'{BASE}/panduan/{role}', wait_until='load')
            await page.wait_for_selector('.guide h2')
            await page.evaluate('document.fonts.ready')
            await page.evaluate("document.querySelectorAll('img').forEach(i => { i.loading = 'eager'; })")
            await page.evaluate('Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })))')
            await page.emulate_media(media='print')
            await page.pdf(path=str(OUT / f'panduan-{role}.pdf'), format='A4', print_background=True,
                           display_header_footer=True, header_template='<span></span>', footer_template=FOOTER,
                           margin={'top': '14mm', 'bottom': '16mm', 'left': '14mm', 'right': '14mm'})
            print('ok', role)
        await browser.close()

asyncio.run(main())
