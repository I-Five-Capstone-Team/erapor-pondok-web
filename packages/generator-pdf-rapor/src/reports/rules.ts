import type { RaporData } from './types.js';
import { isActiveSantri, displayedScore } from './scoreCalculator.js';

export const VERIFY_BASE = 'https://eraporpondok.vercel.app/verify/';
export function verificationUrl(hash: string): string {
  if (!/^[0-9a-f]{64}$/i.test(hash)) throw new Error('QR hash must be 64 hex digits provided by backend.');
  return VERIFY_BASE + hash.toLowerCase();
}
export function validateRapor(data: RaporData): void {
  if (!isActiveSantri(data.santri.status)) throw new Error('Santri tidak aktif tidak boleh dicetak.');
  for (const [label, value] of Object.entries({
    nameArabic: data.santri.nameArabic, examNumber: data.santri.examNumber,
    classArabic: data.santri.classArabic, homeroomArabic: data.santri.homeroomArabic,
    regionArabic: data.santri.regionArabic, year: data.academicYearArabic,
    bismillah: data.bismillahArabic, issueDate: data.issueDateArabic,
  })) if (!value?.trim() || value.length > 115) throw new Error(`Invalid field: ${label}`);
  if (data.santri.examNumberArabic && data.santri.examNumberArabic.length > 115) {
    throw new Error('Arabic exam number too long.');
  }
  if (data.subjects.length < 1 || data.subjects.length > 26) {
    throw new Error('Template Word supports 1-26 subject rows on the back.');
  }
  for (const subject of data.subjects) {
    if (!subject.name.trim() || !subject.arabicName.trim()) throw new Error('Subject names required.');
    if (subject.name.length > 55 || subject.arabicName.length > 75) throw new Error('Subject name too long.');
    displayedScore(subject, data.santri.group);
  }
  for (const [key, val] of Object.entries(data.summary)) {
    if (val !== null && (!Number.isInteger(val) || val < 0 || val > 99999)) throw new Error(`Invalid summary: ${key}`);
  }
  if (data.notes.length > 140) throw new Error('Catatan terlalu panjang untuk kotak Word asli.');
  for (const name of Object.values(data.signatures)) if (name.length > 120) throw new Error('Signature text too long.');
  verificationUrl(data.qrHashSha256);
}
