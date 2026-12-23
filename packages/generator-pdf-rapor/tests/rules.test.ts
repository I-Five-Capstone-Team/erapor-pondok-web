import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoRapor } from '../examples/demoData.js';
import { buildRaporHtml } from '../src/reports/template.js';
import { arabicScoreWords } from '../src/reports/arabicConverter.js';
import { isActiveSantri, displayedScore, calculateSummary, calculateRanks, eligibleForPrinting } from '../src/reports/scoreCalculator.js';
import { verificationUrl } from '../src/reports/rules.js';
import { arabizeCoverText } from '../src/reports/arabicCover.js';

test('nonactive students cannot be printed', () => {
  assert.equal(isActiveSantri('Tidak Aktif (keluar)'),false);
  assert.equal(eligibleForPrinting([demoRapor,{...demoRapor,santri:{...demoRapor.santri,status:'Tidak Aktif'}}]).length,1);
});
test('floor 40, while Ansor night kitab displays empty dash', () => {
  assert.equal(displayedScore({name:'Nahwu',arabicName:'Arabic',score:37},'Pondok'),40);
  assert.equal(displayedScore({name:'Kitab',arabicName:'Arabic',score:0,isNightKitab:true},'Ansor'),null);
  assert.equal(displayedScore({name:'Kitab',arabicName:'Arabic',score:0,isNightKitab:true},'Pondok'),40);
});
test('original 26 scores total 2276, average rounded 88', () => {
  assert.equal(demoRapor.subjects.length,26);
  assert.deepEqual(calculateSummary(demoRapor.subjects,demoRapor.santri.group),{total:2276,average:88});
});
test('competition rank and Arabic wording', () => {
  assert.deepEqual(calculateRanks([{id:'a',average:90},{id:'b',average:90},{id:'c',average:80}]),{a:1,b:1,c:3});
  assert.equal(arabicScoreWords(100),'\u0645\u0627\u0626\u0629');
});
test('QR hash format', () => {
  assert.equal(verificationUrl('a'.repeat(64)),'https://eraporpondok.vercel.app/verify/'+'a'.repeat(64));
  assert.throws(()=>verificationUrl('not-sha256'));
});
test('same Word-based 2-sided layout, Arabic and QR, no NIS', async () => {
  const html=await buildRaporHtml(demoRapor,{fontDataUri:'data:font/ttf;base64,QUJD',qrSvg:'<svg></svg>'});
  assert.equal((html.match(/class="sheet"/g)||[]).length,2);
  assert.equal((html.match(/<tr(?: class="long")?><td class="empty">/g)||[]).length,26);
  assert.match(html,/dir="rtl"/);
  assert.match(html,/stamp-placeholder/);
  assert.match(html,/<svg><\/svg>/);
  assert.doesNotMatch(html,/\bNIS\b/);
});

test('cover displays Arabic-only text and numerals, with unchanged canonical exam ID', async () => {
  assert.equal(arabizeCoverText('2024 - 2025'), '٢٠٢٤ - ٢٠٢٥');
  assert.equal(arabizeCoverText('Gr, S.Pd'), 'جي آر, إس بي دي');
  const sourceId = demoRapor.santri.examNumber;
  const html = await buildRaporHtml(demoRapor, {fontDataUri:'data:font/ttf;base64,QUJD',qrSvg:'<svg></svg>'});
  const front = html.match(/<section class="sheet"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
  const visible = front.replace(/<[^>]*>/g,'');
  assert.doesNotMatch(visible, /[A-Za-z0-9]/);
  assert.match(visible, /٢٠٢٤/);
  assert.equal(demoRapor.santri.examNumber, sourceId);
});
