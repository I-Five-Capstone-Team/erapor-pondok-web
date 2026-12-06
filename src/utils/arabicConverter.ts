/**
 * [M9-11][CALC] Tafqit 0..100, angka Arab-Indic/Masriq,
 * dan nama Latin -> Arab (hasil awal boleh disunting oleh operator).
 * Tidak menyimpan apa pun ke DB; simpan hasil `resolveArabicName` lewat
 * service/form tambah/edit santri yang sudah dipakai aplikasi.
 */

const UNITS = [
  "صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة",
  "سبعة", "ثمانية", "تسعة", "عشرة", "أحد عشر", "اثنا عشر",
  "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر",
  "سبعة عشر", "ثمانية عشر", "تسعة عشر",
] as const;

const TENS: Readonly<Record<number, string>> = {
  20: "عشرون",
  30: "ثلاثون",
  40: "أربعون",
  50: "خمسون",
  60: "ستون",
  70: "سبعون",
  80: "ثمانون",
  90: "تسعون",
};

/** Terbilang bilangan bulat Arab 0 sampai 100 (tanpa satuan mata uang). */
export function convertToArabicText(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    throw new RangeError("Tafqit hanya menerima bilangan bulat antara 0 dan 100.");
  }
  if (value === 100) return "مائة";
  if (value < 20) return UNITS[value];
  const tens = Math.floor(value / 10) * 10;
  const unit = value % 10;
  return unit === 0 ? TENS[tens] : `${UNITS[unit]} و${TENS[tens]}`;
}

/** 0123456789 -> ٠١٢٣٤٥٦٧٨٩. Simbol desimal/minus dibiarkan. */
export function toArabicIndicDigits(value: number | string): string {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new RangeError("Angka harus finite.");
  }
  return String(value).replace(/[0-9]/g, (digit) =>
    String.fromCharCode(0x0660 + Number(digit)));
}

/** Alias jelas untuk istilah "angka masrik" yang dipakai di kartu Trello. */
export const convertToMasriqDigits = toArabicIndicDigits;

/** Nama umum yang memiliki ejaan Arab baku/lebih dikenal. */
const NAMES: Readonly<Record<string, string>> = {
  muhammad: "محمد",
  muhamad: "محمد",
  mohamad: "محمد",
  mohammad: "محمد",
  ahmad: "أحمد",
  achmad: "أحمد",
  ali: "علي",
  aly: "علي",
  hasan: "حسن",
  husain: "حسين",
  husein: "حسين",
  hussein: "حسين",
  abdullah: "عبد الله",
  abdurrahman: "عبد الرحمن",
  abdul: "عبد",
  rahman: "الرحمن",
  rahim: "الرحيم",
  fatimah: "فاطمة",
  fatima: "فاطمة",
  aisyah: "عائشة",
  aisha: "عائشة",
  aishah: "عائشة",
  zainab: "زينب",
  zaynab: "زينب",
  zahra: "زهراء",
  azzahra: "الزهراء",
  nur: "نور",
  noor: "نور",
  huda: "هدى",
  siti: "سيتي",
  rizki: "رزقي",
  rizky: "رزقي",
  rasyid: "رشيد",
  rashid: "رشيد",
  fauzan: "فوزان",
  faiz: "فائز",
  fikri: "فكري",
  ibrahim: "إبراهيم",
  yusuf: "يوسف",
  zakaria: "زكريا",
  maryam: "مريم",
  salma: "سلمى",
  hana: "هناء",
  amina: "أمينة",
  aminah: "أمينة",
};

const TWO_LETTER: Readonly<Record<string, string>> = {
  sy: "ش", sh: "ش", kh: "خ", gh: "غ", dz: "ذ",
  dh: "ض", th: "ث", ts: "ث", ny: "ني", ng: "نغ",
  ch: "خ", ph: "ف",
};

const ONE_LETTER: Readonly<Record<string, string>> = {
  a: "ا", b: "ب", c: "تش", d: "د", e: "ي", f: "ف", g: "غ",
  h: "ه", i: "ي", j: "ج", k: "ك", l: "ل", m: "م", n: "ن",
  o: "و", p: "ب", q: "ق", r: "ر", s: "س", t: "ت", u: "و",
  v: "ف", w: "و", x: "كس", y: "ي", z: "ز",
};

function convertWord(word: string): string {
  const normalized = word.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (NAMES[normalized]) return NAMES[normalized];
  let result = "";
  for (let i = 0; i < normalized.length;) {
    const pair = normalized.slice(i, i + 2);
    if (TWO_LETTER[pair]) {
      result += TWO_LETTER[pair];
      i += 2;
      continue;
    }
    const character = normalized[i];
    result += ONE_LETTER[character] ?? character;
    i += 1;
  }
  return result;
}

/**
 * Konversi awalan nama Latin -> Arab secara deterministik.
 * Nama orang tidak mempunyai transliterasi yang selalu tunggal;
 * hasil harus dapat dikoreksi secara manual sebelum disimpan.
 */
export function convertLatinNameToArabic(namaLatin: string): string {
  if (typeof namaLatin !== "string") throw new TypeError("Nama Latin harus string.");
  const normalized = namaLatin.trim().replace(/\s+/g, " ");
  if (!normalized) return "";
  return normalized.split(/([\s-]+)/).map((part) => {
    if (part === "-" || /^\s+$/.test(part)) return part;
    // Hanya alfanumerik Latin dan apostrof; tanda lain dipertahankan.
    return part.split(/([^A-Za-zÀ-ÿ']+)/).map((chunk) =>
      /^[A-Za-zÀ-ÿ']+$/.test(chunk)
        ? convertWord(chunk.replace(/'/g, ""))
        : chunk).join("");
  }).join("");
}

/**
 * Pengeditan nama: jika operator sudah mengisi nama Arab, jangan overwrite.
 * Saat nama Arab kosong, buat nilai default dari nama Latin.
 */
export function resolveArabicName(
  namaLatin: string,
  namaArabSaatIni?: string | null,
): string {
  if (typeof namaArabSaatIni === "string" && namaArabSaatIni.trim()) {
    return namaArabSaatIni.trim();
  }
  return convertLatinNameToArabic(namaLatin);
}

/** Data siap diteruskan ke adapter DB, bukan perintah untuk menyimpan DB. */
export function prepareStudentNameFields(input: {
  namaLatin: string;
  namaArab?: string | null;
}): { namaLatin: string; namaArab: string } {
  return {
    namaLatin: input.namaLatin.trim(),
    namaArab: resolveArabicName(input.namaLatin, input.namaArab),
  };
}
