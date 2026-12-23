import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { RaporAssets, RaporData, RaporSubject } from './types.js';
import { displayedScore, calculateSummary } from './scoreCalculator.js';
import { arabicScoreWords } from './arabicConverter.js';
import { validateRapor } from './rules.js';
import { arabizeCoverText } from './arabicCover.js';

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
const ar = (s: unknown) => `<span class="ar" lang="ar" dir="rtl">${escapeHtml(s)}</span>`;
const labels = {
  year: '\u0644\u0622\u062e\u0631 \u0627\u0644\u0633\u0646\u0629 \u0627\u0644\u062f\u0631\u0627\u0633\u064a\u0629 :',
  name: '\u0627\u0633\u0645 \u0637\u0627\u0644\u0628 :',
  homeroom: '\u0648\u0644\u064a \u0627\u0644\u0641\u0635\u0644',
  exam: '\u0631\u0642\u0645 \u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u0641\u064a \u0627\u0644\u0627\u0645\u062a\u062d\u0627\u0646',
  className: '\u0627\u0644\u0641\u0635\u0644 :',
  region: '\u0627\u0644\u062f\u0627\u0626\u0631\u0629',
  total: '\u0627\u0644\u0645\u062c\u0645\u0648\u0639',
  average: '\u0645\u0639\u062f\u0644 \u0627\u0644\u0646\u062a\u064a\u062c\u0629',
  rank: '\u0627\u0644\u062a\u0631\u062a\u064a\u0628',
  alfiyah: '\u0645\u062c\u0645\u0648\u0639 \u062d\u0641\u0638 \u0623\u0644\u0641\u064a\u0629',
  conduct: '\u0627\u0644\u0623\u062d\u0648\u0627\u0644',
  cleanliness: '\u0627\u0644\u0646\u0638\u0627\u0641\u0629',
  discipline: '\u0627\u0644\u0645\u0648\u0627\u0638\u0628\u0629',
  behavior: '\u0627\u0644\u0633\u0644\u0648\u0643',
  absence: '\u0623\u064a\u0627\u0645 \u0627\u0644\u063a\u064a\u0627\u0628',
  sick: '\u0627\u0644\u0645\u0631\u0636',
  permitted: '\u0627\u0644\u0627\u0633\u062a\u0626\u0630\u0627\u0646',
  other: '\u0627\u0644\u0622\u062e\u0631',
  notes: '\u0627\u0644\u0645\u0644\u0627\u062d\u0638\u0629 :',
  parent: '\u0648\u0644\u064a \u0627\u0644\u0623\u0645\u0631',
  homeroomSign: '\u0648\u0644\u064a \u0627\u0644\u0641\u0635\u0644',
  principal: '\u0645\u062f\u064a\u0631 \u0627\u0644\u0645\u0639\u0647\u062f'
};

function field(label: string, content: string, small = false): string {
  return `<div class="cover-field${small?' small':''}"><div class="value ar" lang="ar" dir="rtl">${escapeHtml(arabizeCoverText(content))}</div><div class="colon">:</div><div class="key ar" lang="ar" dir="rtl">${escapeHtml(label)}</div></div>`;
}
function subjectRow(subject: RaporSubject, idx: number, group: string): string {
  const score = displayedScore(subject,group);
  const words = score === null ? '-' :
    (score === subject.score && subject.scoreArabicWords?.trim() ? subject.scoreArabicWords : arabicScoreWords(score));
  const long = (subject.arabicName.length > 20 || subject.name.length > 26);
  return `<tr${long?' class="long"':''}><td class="empty"></td>`+
   `<td class="words">${ar(words)}</td><td class="score">${score === null ? '-' : score}</td>`+
   `<td class="number">${idx+1}.</td><td class="subject">${escapeHtml(subject.name)}</td>`+
   `<td class="subject-ar">${ar(subject.arabicName)}</td></tr>`;
}
function sig(title: string, name: string, signatureImage?: string): string {
  const im = signatureImage ? `<img class="sig-image" src="${escapeHtml(signatureImage)}" alt="Tanda tangan pada template Word">`:'';
  return `<div class="signature"><div class="sig-title ar" lang="ar" dir="rtl">${escapeHtml(title)}</div><div class="sig-space">${im}</div><div class="sig-name ar" lang="ar" dir="rtl">${escapeHtml(name)}</div></div>`;
}
export async function buildRaporHtml(data: RaporData, assets: RaporAssets, templateHtmlPath?: string): Promise<string> {
  validateRapor(data);
  if (!assets.fontDataUri.startsWith('data:font/')) throw new Error('An embedded Amiri font is required.');
  if (!/^<svg[\s>]/.test(assets.qrSvg.trim())) throw new Error('A QR SVG is required.');
  const path = templateHtmlPath ?? resolve(process.cwd(), 'src/reports/rapor.html');
  let html = await readFile(path,'utf8');
  const cover = [field(labels.name,data.santri.nameArabic),field(labels.homeroom,data.santri.homeroomArabic,true),
    field(labels.exam,data.santri.examNumberArabic || data.santri.examNumber,true),field(labels.className,data.santri.classArabic,true),field(labels.region,data.santri.regionArabic)];
  const sum = calculateSummary(data.subjects,data.santri.group);
  const summaryData = [
    ['Jumlah', labels.total, sum.total],['Rata-rata',labels.average,sum.average],
    ['Ranking',labels.rank,data.summary.ranking],['Jumlah Hafalan Alfiyah',labels.alfiyah,data.summary.alfiyahCount]
  ];
  const summaryRows = summaryData.map(([id,label,val])=>`<tr><td>${val === null?'-':val}</td><td>${id}</td><td>${ar(label)}</td></tr>`).join('');
  const conductData = [[labels.cleanliness,data.summary.cleanliness],[labels.discipline,data.summary.discipline],[labels.behavior,data.summary.behavior]];
  const conductRows = conductData.map(([label,value])=>`<tr><td>${value === null?'-':value}</td><td>${ar(label)}</td></tr>`).join('');
  const absences = [[labels.sick,data.summary.sick],[labels.permitted,data.summary.permitted],[labels.other,data.summary.other]];
  const absenceRows = absences.map(([label,value])=>`<tr><td>${value}</td><td>${ar(label)}</td></tr>`).join('');
  const stamp = assets.stampDataUri
    ? `<img class="stamp" src="${escapeHtml(assets.stampDataUri)}" alt="Cap resmi pondok">`
    : `<div class="stamp-placeholder"><span>TEMPAT</span><span>STEMPEL</span><span>RESMI</span></div>`;
  const logo = assets.logoDataUri
    ? `<img class="logo" src="${escapeHtml(assets.logoDataUri)}" alt="Logo pondok">`
    : `<div class="logo-placeholder">LOGO</div>`;
  const signatures = sig(labels.parent,data.signatures.parentArabic)
    +sig(labels.homeroomSign,data.signatures.homeroomArabic)
    +sig(labels.principal,data.signatures.principalArabic,assets.principalSignatureDataUri);
  const binding: Record<string,string> = {
    FONT_CSS:`@font-face{font-family:'AmiriEmbedded';src:url('${assets.fontDataUri}');font-weight:100 900;font-style:normal;font-display:block}`,
    COVER_YEAR_LABEL:escapeHtml(labels.year),YEAR:escapeHtml(arabizeCoverText(data.academicYearArabic)),
    COVER_FIELDS:cover.join(''),BISMILLAH:escapeHtml(data.bismillahArabic),
    BACK_NAME:escapeHtml(data.santri.nameArabic),BACK_CLASS:escapeHtml(data.santri.classArabic),
    CLASS_LABEL:escapeHtml(labels.className),NAME_LABEL:escapeHtml(labels.name),
    SUBJECT_ROWS:data.subjects.map((s,i)=>subjectRow(s,i,data.santri.group)).join(''),
    CONDUCT_LABEL:escapeHtml(labels.conduct),CONDUCT_ROWS:conductRows,
    SUMMARY_ROWS:summaryRows,ABSENCE_LABEL:escapeHtml(labels.absence),ABSENCE_ROWS:absenceRows,
    NOTE_LABEL:escapeHtml(labels.notes),NOTES:escapeHtml(data.notes),
    QR_SVG:assets.qrSvg,STAMP:stamp,LOGO:logo,ISSUE_DATE:escapeHtml(data.issueDateArabic),SIGNATURES:signatures,
  };
  for (const [name,value] of Object.entries(binding)) html=html.replaceAll(`{{${name}}}`,value);
  if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error('HTML contains unresolved report placeholder(s).');
  return html;
}
