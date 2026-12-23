import type { RaporData, RaporSubject } from './types.js';

export function isActiveSantri(status: string): boolean {
  return ['aktif','active'].includes(status.trim().toLocaleLowerCase('id-ID'));
}
export function isAnsor(group: string): boolean {
  return group.trim().toLocaleLowerCase('id-ID') === 'ansor';
}
/** Null means no recorded score. Ansor night kitab shows -, never 0. */
export function displayedScore(subject: RaporSubject, group: string): number | null {
  if (subject.isNightKitab && isAnsor(group)) return null;
  if (subject.score === null) return null;
  if (!Number.isInteger(subject.score) || subject.score < 0 || subject.score > 100) {
    throw new Error(`Invalid mark for ${subject.name}`);
  }
  return Math.max(40, subject.score);
}
export function calculateSummary(subjects: RaporSubject[], group: string) {
  const marks = subjects.map(s => displayedScore(s, group)).filter((v): v is number => v !== null);
  if (!marks.length) return { total: null, average: null };
  const total = marks.reduce((a,b) => a+b,0);
  return { total, average: Math.round(total / marks.length) };
}
/** Rank by displayed average, equal averages receive equal competition ranks. */
export function calculateRanks(items: Array<{ id: string; average: number }>): Record<string, number> {
  const sorted = [...items].sort((a,b) => b.average-a.average);
  const result: Record<string,number> = {};
  sorted.forEach((v,i) => {
    if (result[v.id] !== undefined) throw new Error('Duplicate student id in ranking input.');
    result[v.id] = i > 0 && sorted[i-1].average === v.average ? result[sorted[i-1].id] : i+1;
  });
  return result;
}
export function eligibleForPrinting(reports: RaporData[]): RaporData[] {
  return reports.filter(r => isActiveSantri(r.santri.status));
}
