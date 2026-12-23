import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import puppeteer from 'puppeteer-core';
import QRCode from 'qrcode';
import type { RaporPdfOptions, RaporData } from './types.js';
import { isActiveSantri } from './scoreCalculator.js';
import { verificationUrl } from './rules.js';
import { buildRaporHtml } from './template.js';

async function embeddedFont(path:string):Promise<string> {
  const ext=extname(path).toLowerCase();
  const mime:Record<string,string>={'.ttf':'font/ttf','.otf':'font/otf','.woff':'font/woff','.woff2':'font/woff2'};
  if (!mime[ext]) throw new Error('Amiri font path must end with .ttf, .otf, .woff or .woff2');
  return `data:${mime[ext]};base64,${(await readFile(path)).toString('base64')}`;
}
async function embeddedImage(path?:string):Promise<string|undefined> {
  if(!path) return;
  const ext=extname(path).toLowerCase();
  const mime:Record<string,string>={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'};
  if(!mime[ext]) throw new Error('Logo/cap/signature image must be PNG, JPG, or WebP');
  const bytes=await readFile(path);
  if(bytes.length>2_000_000)throw new Error('Image size exceeds 2 MB');
  return `data:${mime[ext]};base64,${bytes.toString('base64')}`;
}
/** PDF direct from Supabase-mapped data: never convert via Word or Excel. */
export async function generateRaporPdf(data:RaporData, options:RaporPdfOptions):Promise<Buffer|null> {
  if(!isActiveSantri(data.santri.status))return null;
  // QR hash is issued and recorded by your server, NOT calculated from public student data.
  const qrUrl=verificationUrl(data.qrHashSha256);
  const [fontDataUri, qrSvg, stampDataUri, logoDataUri, principalSignatureDataUri] = await Promise.all([
    embeddedFont(options.amiriFontPath),
    QRCode.toString(qrUrl,{type:'svg',errorCorrectionLevel:'M',margin:1}),
    embeddedImage(options.officialStampPath),embeddedImage(options.logoPath),embeddedImage(options.principalSignaturePath)
  ]);
  const html=await buildRaporHtml(data,{fontDataUri,qrSvg,stampDataUri,logoDataUri,principalSignatureDataUri},options.templateHtmlPath);
  const browser=await puppeteer.launch({executablePath:options.chromiumExecutablePath,headless:true,args:['--no-sandbox','--disable-setuid-sandbox','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage();
    await page.setContent(html,{waitUntil:'load'});
    await page.evaluate(async()=>{await document.fonts.ready;});
    const overflow=await page.evaluate(()=>Array.from(document.querySelectorAll<HTMLElement>('.sheet')).map(s=>({
      visibleHeight:s.clientHeight,scrollHeight:s.scrollHeight,visibleWidth:s.clientWidth,scrollWidth:s.scrollWidth,
      bottomOfContent:Math.max(...Array.from(s.children).map(e=>e.getBoundingClientRect().bottom)),sheetBottom:s.getBoundingClientRect().bottom
    })));
    if(overflow.length!==2||overflow.some(s=>s.scrollHeight>s.visibleHeight+1||s.scrollWidth>s.visibleWidth+1||s.bottomOfContent>s.sheetBottom+1)) {
      throw new Error('Report content overflows two A4 sides: '+JSON.stringify(overflow));
    }
    const pdf=await page.pdf({format:'A4',preferCSSPageSize:true,printBackground:true,margin:{top:'0mm',right:'0mm',bottom:'0mm',left:'0mm'}});
    return Buffer.from(pdf);
  } finally {await browser.close();}
}
