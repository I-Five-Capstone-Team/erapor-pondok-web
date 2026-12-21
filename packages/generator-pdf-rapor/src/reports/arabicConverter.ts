/** Arabic number wording for 0..100, from displayed final marks. */
export function arabicScoreWords(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    throw new Error('Arabic score wording accepts whole numbers 0-100 only.');
  }
  if (value === 100) return '\u0645\u0627\u0626\u0629';
  if (value === 0) return '\u0635\u0641\u0631';
  const ones = ['', '\u0648\u0627\u062d\u062f', '\u0627\u062b\u0646\u0627\u0646', '\u062b\u0644\u0627\u062b\u0629', '\u0623\u0631\u0628\u0639\u0629', '\u062e\u0645\u0633\u0629', '\u0633\u062a\u0629', '\u0633\u0628\u0639\u0629', '\u062b\u0645\u0627\u0646\u064a\u0629', '\u062a\u0633\u0639\u0629'];
  const teens = ['\u0639\u0634\u0631\u0629','\u0623\u062d\u062f \u0639\u0634\u0631','\u0627\u062b\u0646\u0627 \u0639\u0634\u0631','\u062b\u0644\u0627\u062b\u0629 \u0639\u0634\u0631','\u0623\u0631\u0628\u0639\u0629 \u0639\u0634\u0631','\u062e\u0645\u0633\u0629 \u0639\u0634\u0631','\u0633\u062a\u0629 \u0639\u0634\u0631','\u0633\u0628\u0639\u0629 \u0639\u0634\u0631','\u062b\u0645\u0627\u0646\u064a\u0629 \u0639\u0634\u0631','\u062a\u0633\u0639\u0629 \u0639\u0634\u0631'];
  const tens = ['','','\u0639\u0634\u0631\u0648\u0646','\u062b\u0644\u0627\u062b\u0648\u0646','\u0623\u0631\u0628\u0639\u0648\u0646','\u062e\u0645\u0633\u0648\u0646','\u0633\u062a\u0648\u0646','\u0633\u0628\u0639\u0648\u0646','\u062b\u0645\u0627\u0646\u0648\u0646','\u062a\u0633\u0639\u0648\u0646'];
  if (value < 10) return ones[value];
  if (value < 20) return teens[value - 10];
  const one = value % 10;
  return one ? `${ones[one]} \u0648 ${tens[Math.floor(value / 10)]}` : tens[value / 10];
}
