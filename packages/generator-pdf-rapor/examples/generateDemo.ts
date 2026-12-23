import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { demoRapor } from './demoData.js';
import { generateRaporPdf } from '../src/reports/index.js';

const pdf = await generateRaporPdf(demoRapor, {
  chromiumExecutablePath: process.env.CHROME_PATH ?? (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/usr/bin/chromium'),
  amiriFontPath: process.env.AMIRI_FONT_PATH ?? resolve('node_modules/@fontsource/amiri/files/amiri-arabic-400-normal.woff2'),
  templateHtmlPath: resolve('src/reports/rapor.html'),
  principalSignaturePath: resolve('assets/signature_from_original_word.png'),
  // officialStampPath: resolve('private/assets/stempel-resmi.png'), // only real, approved scan
  // logoPath: resolve('private/assets/logo-resmi.png'), // once approved
});
if (!pdf) throw new Error('Santri tidak aktif, cetak dibatalkan.');
await mkdir('sample',{recursive:true});
await writeFile('sample/rapor-contoh.pdf',pdf);
console.log('PDF generated: sample/rapor-contoh.pdf');
