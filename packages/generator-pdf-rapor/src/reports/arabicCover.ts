/**
 * Present cover identity using Arabic script and Arabic-Indic numerals.
 * The original identifiers (e.g., examNumber) remain unchanged in application data.
 * Only the visual cover uses the Arabic rendering required by the Word template.
 */
const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
const letterNames: Record<string, string> = {
  A:'إيه', B:'بي', C:'سي', D:'دي', E:'إي', F:'إف', G:'جي', H:'إتش',
  I:'آي', J:'جاي', K:'كي', L:'إل', M:'إم', N:'إن', O:'أو', P:'بي',
  Q:'كيو', R:'آر', S:'إس', T:'تي', U:'يو', V:'في', W:'دبليو',
  X:'إكس', Y:'واي', Z:'زد'
};
const established: Record<string,string> = {
  // Acronyms in example participant number, retained as readable letter names.
  PAS: 'بي إيه إس', SMP: 'إس إم بي', PNH: 'بي إن إتش',
  // Latin educational titles in original Word. Transliteration avoids inserting new titles.
  GR: 'جي آر', 'S.PD': 'إس بي دي'
};
export function toArabicIndicDigits(text: string): string {
  return text.replace(/[0-9]/g, number => arabicDigits[Number(number)]);
}
export function arabizeCoverText(text: string): string {
  // Transliterate only presentation text. Never use this to alter DB primary keys.
  const arabicLetters = String(text).replace(/[A-Za-z]+(?:\.[A-Za-z]+)*/g, token => {
    const key = token.toUpperCase();
    return established[key] ?? [...key].map(letter => letterNames[letter]).join(' ');
  });
  return toArabicIndicDigits(arabicLetters);
}
