/**
 * [M9-11][CALC] Perhitungan nilai, floor rapor, santri Ansor, 6 KUI, ranking.
 * Modul ini pure (tanpa query database / efek samping) agar nilai asli di DB
 * TIDAK berubah ketika rapor menerapkan tampilan minimum 40.
 *
 * Integrator WAJIB memakai bobot resmi per mata pelajaran dari konfigurasi/SRS.
 */

export interface PondokScoreInput {
  nilaiTulis: number;
  nilaiLisan: number;
  bobotTulis: number;
  bobotLisan: number;
}

export type SubjectScoreInput =
  | ({ jenis: "pondok" } & PondokScoreInput)
  | { jenis: "umum"; nilaiSekolah: number };

/** Jenis kitab malam wajib ditandai dari metadata mapel, bukan teks judulnya. */
export type JenisMapel = "pondok" | "umum" | "kitab_malam";

export interface NilaiMapel {
  mapelId: string;
  jenisMapel: JenisMapel;
  /** Raw value (0..100); null artinya TIDAK ADA nilai, bukan nol. */
  nilai: number | null;
}

export interface SantriRaportInput {
  santriId: string;
  nama: string;
  rombelId: string;
  kelas: string;
  /** mis. "Ansor" atau "Mondok"; selain Ansor diperlakukan sebagai biasa. */
  kategoriSantri: string;
  nilaiMapel: readonly NilaiMapel[];
  /** Bila ada flag lain dari DB, false tetap menonaktifkan rapor. */
  isActiveRaport?: boolean;
}

export interface NilaiTampilanRapor extends NilaiMapel {
  /** Hanya untuk cetak atau pratinjau, bukan data untuk disimpan ke DB. */
  nilaiTampil: number | null;
}

export interface RekapSantri {
  santriId: string;
  nama: string;
  rombelId: string;
  kelas: string;
  kategoriSantri: string;
  is_active_raport: boolean;
  nilaiMapel: NilaiTampilanRapor[];
  /** Rata-rata nilai ASLI tanpa floor 40 dan tanpa NULL. */
  rataRataAsli: number | null;
}

export interface PeringkatSantri extends RekapSantri {
  /** Peringkat 1-based; seri berbagi peringkat, berikutnya lompat (1,1,3). */
  peringkat: number;
}

function validateScore(value: number, label = "Nilai"): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new RangeError(`${label} harus bilangan antara 0 dan 100.`);
  }
}

function validateWeight(value: number, label: string): void {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} harus bilangan tidak negatif.`);
  }
}

/** Hitung nilai mapel pondok: (tulis*bobot + lisan*bobot) / total bobot. */
export function calculatePondokScore(input: PondokScoreInput): number {
  const { nilaiTulis, nilaiLisan, bobotTulis, bobotLisan } = input;
  validateScore(nilaiTulis, "Nilai Tahriri");
  validateScore(nilaiLisan, "Nilai Syafahi");
  validateWeight(bobotTulis, "Bobot Tahriri");
  validateWeight(bobotLisan, "Bobot Syafahi");
  const totalBobot = bobotTulis + bobotLisan;
  if (!Number.isFinite(totalBobot) || totalBobot <= 0) {
    throw new RangeError("Jumlah bobot Tahriri + Syafahi harus lebih dari nol.");
  }
  return (nilaiTulis * bobotTulis + nilaiLisan * bobotLisan) / totalBobot;
}

/** Nilai mapel umum langsung dari sekolah umum (tanpa penimbangan ulang). */
export function calculateGeneralScore(nilaiSekolah: number): number {
  validateScore(nilaiSekolah, "Nilai sekolah umum");
  return nilaiSekolah;
}

export function calculateSubjectScore(input: SubjectScoreInput): number {
  return input.jenis === "pondok"
    ? calculatePondokScore(input)
    : calculateGeneralScore(input.nilaiSekolah);
}

/**
 * Kompatibel dengan stub asli calculateFinalScore(_scores: number[]): number.
 * null diabaikan saat menghitung rata-rata, BUKAN dianggap angka nol.
 * Kosong/semua-null menghasilkan null pada fungsi nullable terpisah.
 */
export function calculateFinalScore(scores: readonly (number | null)[]): number {
  const result = calculateAverageOrNull(scores);
  if (result === null) {
    throw new RangeError("Minimal satu nilai tidak-null diperlukan.");
  }
  return result;
}

export function calculateAverageOrNull(scores: readonly (number | null)[]): number | null {
  if (!Array.isArray(scores)) {
    throw new TypeError("Daftar nilai harus berupa array.");
  }
  let sum = 0;
  let count = 0;
  for (const score of scores) {
    if (score === null) continue;
    validateScore(score);
    sum += score;
    count += 1;
  }
  return count === 0 ? null : sum / count;
}

/**
 * Aturan floor: angka 0..39.999... menjadi 40 hanya di cetak/pratinjau.
 * Tidak berlaku untuk rangking, rata-rata, atau update database.
 */
export function getReportDisplayScore(nilaiAsli: number | null): number | null {
  if (nilaiAsli === null) return null;
  validateScore(nilaiAsli);
  return Math.max(40, nilaiAsli);
}

export function isSantriAnsor(kategoriSantri: string): boolean {
  return /^(santri\s+)?ansor$/i.test(kategoriSantri.trim());
}

/** Kelas 6 KUI tidak berhak masuk cetak rapor aktif. */
export function isActiveRaportForClass(kelas: string): boolean {
  const normalized = kelas.trim().replace(/[\s_-]+/g, " ").toUpperCase();
  return normalized !== "6 KUI" && normalized !== "KELAS 6 KUI";
}

/**
 * Ansor: nilai kitab malam diperlakukan NULL untuk kalkulasi rapor.
 * Untuk persistensi aturan NULL di database, backend harus memakai nilai
 * hasil normalisasi dan menyimpan NULL, bukan angka nol.
 */
export function normalizeAnsorNilaiMapel(
  kategoriSantri: string,
  nilaiMapel: readonly NilaiMapel[],
): NilaiMapel[] {
  const ansor = isSantriAnsor(kategoriSantri);
  return nilaiMapel.map((mapel) => {
    if (mapel.nilai !== null) validateScore(mapel.nilai, `Nilai mapel ${mapel.mapelId}`);
    return {
      ...mapel,
      nilai: ansor && mapel.jenisMapel === "kitab_malam" ? null : mapel.nilai,
    };
  });
}

/**
 * Tabel rekap untuk rapor: nilai mentah tetap tersedia, nilai cetak terpisah.
 * Rata-rata memakai nilai sebelum floor. Tidak memodifikasi input.
 */
export function buildStudentReport(input: SantriRaportInput): RekapSantri {
  const normalized = normalizeAnsorNilaiMapel(input.kategoriSantri, input.nilaiMapel);
  const nilaiMapel: NilaiTampilanRapor[] = normalized.map((nilai) => ({
    ...nilai,
    nilaiTampil: getReportDisplayScore(nilai.nilai),
  }));
  const is_active_raport = isActiveRaportForClass(input.kelas)
    && input.isActiveRaport !== false;
  return {
    santriId: input.santriId,
    nama: input.nama,
    rombelId: input.rombelId,
    kelas: input.kelas,
    kategoriSantri: input.kategoriSantri,
    is_active_raport,
    nilaiMapel,
    rataRataAsli: calculateAverageOrNull(normalized.map((mapel) => mapel.nilai)),
  };
}

/**
 * Peringkat hanya di rombel yang sama. Mengurutkan rata-rata ASLI tertinggi.
 * Skor seri berbagi peringkat; perbedaan float <= 1e-9 dianggap seri.
 * Santri tidak aktif (termasuk 6 KUI) dan tanpa nilai dikecualikan.
 */
export function rankStudents(inputs: readonly SantriRaportInput[]): PeringkatSantri[] {
  const reports = inputs.map(buildStudentReport)
    .filter((r): r is RekapSantri & { rataRataAsli: number } =>
      r.is_active_raport && r.rataRataAsli !== null);
  const groups = new Map<string, Array<RekapSantri & { rataRataAsli: number }>>();
  for (const report of reports) {
    const students = groups.get(report.rombelId) ?? [];
    students.push(report);
    groups.set(report.rombelId, students);
  }
  const result: PeringkatSantri[] = [];
  for (const group of groups.values()) {
    group.sort((a, b) => b.rataRataAsli - a.rataRataAsli
      || a.santriId.localeCompare(b.santriId));
    let rank = 0;
    let previousScore: number | null = null;
    group.forEach((student, index) => {
      if (previousScore === null || Math.abs(student.rataRataAsli - previousScore) > 1e-9) {
        rank = index + 1;
      }
      result.push({ ...student, peringkat: rank });
      previousScore = student.rataRataAsli;
    });
  }
  return result;
}
