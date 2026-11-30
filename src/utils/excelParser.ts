import * as XLSX from "xlsx";

// ============================================================================
// TIPE BERSAMA UNTUK PRATINJAU & VALIDASI IMPOR EXCEL
// ============================================================================

export interface ParseRowError {
  rowNumber: number;
  identifier: string;
  message: string;
}

export interface ParsePreviewResult<T> {
  isValid: boolean;
  validRows: T[];
  invalidRows: Record<string, unknown>[];
  errors: ParseRowError[];
  summary: {
    totalRows: number;
    validCount: number;
    invalidCount: number;
  };
}

// ============================================================================
// HELPER NORMALISASI HEADER & BACA SHEET DINAMIS (MULTI-SHEET SCAN)
// ============================================================================

function normalizeKey(key: string): string {
  return key
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

function readNormalizedSheetRows(buffer: ArrayBuffer): {
  rows: Array<{
    rowNumber: number;
    data: Record<string, unknown>;
    raw: Record<string, unknown>;
  }>;
} {
  const workbook = XLSX.read(buffer, { type: "array" });
  if (workbook.SheetNames.length === 0) {
    throw new Error("File spreadsheet kosong atau tidak memiliki sheet.");
  }

  const knownHeaders = new Set([
    "no_peserta",
    "nis",
    "nama_latin",
    "nama_lengkap",
    "nip",
    "mata_pelajaran",
    "mapel",
    "nilai_akhir",
    "nilai_tulis",
  ]);

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });
    if (matrix.length === 0) continue;

    let headerRowIdx = -1;
    for (let i = 0; i < Math.min(matrix.length, 15); i++) {
      const rowCells = (matrix[i] ?? []).map((cell) =>
        normalizeKey(String(cell ?? ""))
      );
      const matchCount = rowCells.filter((cell) => knownHeaders.has(cell)).length;
      if (matchCount >= 2 || rowCells.some((cell) => knownHeaders.has(cell))) {
        headerRowIdx = i;
        break;
      }
    }

    if (headerRowIdx === -1) continue;

    const headerCells = (matrix[headerRowIdx] ?? []).map((cell) =>
      String(cell ?? "").trim()
    );
    const normalizedHeaders = headerCells.map(normalizeKey);

    const rows: Array<{
      rowNumber: number;
      data: Record<string, unknown>;
      raw: Record<string, unknown>;
    }> = [];

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const rowArr = matrix[r] ?? [];
      const data: Record<string, unknown> = {};
      const raw: Record<string, unknown> = {};
      let hasAnyValue = false;

      normalizedHeaders.forEach((normKey, cIdx) => {
        if (!normKey) return;
        const val = rowArr[cIdx] ?? "";
        if (String(val).trim() !== "") hasAnyValue = true;
        data[normKey] = val;
        raw[headerCells[cIdx] || normKey] = val;
      });

      if (hasAnyValue) {
        rows.push({ rowNumber: r + 1, data, raw });
      }
    }

    if (rows.length > 0) {
      return { rows };
    }
  }

  return { rows: [] };
}

// ============================================================================
// 1. MODUL SANTRI (public.santri)
// ============================================================================

export interface SantriImportRow {
  no_peserta: string;
  nis?: string | null;
  nama_latin: string;
  nama_arab?: string | null;
  jk: "L" | "P";
  jk_arab?: string | null;
  tempat_lahir?: string | null;
  tanggal_lahir?: string | null;
  asal?: string | null;
  daerah?: string | null;
  kelas_id?: number | null;
  tipologi_santri?: string | null;
  is_active: boolean;
  preview?: {
    nama_kelas: string;
    kelas_nama: string;
  };
}

export function downloadTemplateSantri() {
  const sampleRows = [
    {
      no_peserta: "2026001",
      nis: "1020301",
      nama_latin: "Ahmad Fauzi",
      nama_arab: "أحمد فوزي",
      jk: "L",
      asal: "Garut",
      daerah: "Jawa Barat",
      kelas: "1 KUI A",
      tipologi_santri: "Mukim",
    },
    {
      no_peserta: "2026002",
      nis: "1020302",
      nama_latin: "Siti Aminah",
      nama_arab: "ستي أمينة",
      jk: "P",
      asal: "Bandung",
      daerah: "Jawa Barat",
      kelas: "1 KUI B",
      tipologi_santri: "Mukim",
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet["!cols"] = [
    { wch: 16 },
    { wch: 16 },
    { wch: 26 },
    { wch: 24 },
    { wch: 8 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Data_Santri");
  XLSX.writeFile(workbook, "Template_Import_Santri.xlsx");
}

export async function parseSantriSpreadsheet(
  file: File,
  refs: {
    existingNoPesertaSet?: Set<string>;
    existingNisSet?: Set<string>;
    kelasLookupMap: Map<string, number>;
  }
): Promise<ParsePreviewResult<SantriImportRow>> {
  const buffer = await file.arrayBuffer();
  const { rows } = readNormalizedSheetRows(buffer);

  const validRows: SantriImportRow[] = [];
  const invalidRows: Record<string, unknown>[] = [];
  const errors: ParseRowError[] = [];
  const seenNoPeserta = new Set<string>();
  const seenNis = new Set<string>();

  rows.forEach(({ rowNumber, data, raw }) => {
    const noPeserta = String(data.no_peserta ?? "").trim();
    const nis = String(data.nis ?? "").trim();
    const namaLatin = String(data.nama_latin ?? data.nama ?? "").trim();
    const namaArab = String(data.nama_arab ?? "").trim();
    const rawJk = String(data.jk ?? data.jenis_kelamin ?? "").trim().toUpperCase();
    const rawJkArab = String(data.jk_arab ?? "").trim();
    const tempatLahir = String(data.tempat_lahir ?? "").trim();
    const tanggalLahir = String(data.tanggal_lahir ?? "").trim();
    const asal = String(data.asal ?? "").trim();
    const daerah = String(data.daerah ?? "").trim();
    const rawKelas = String(data.kelas ?? data.nama_kelas ?? "").trim();
    const tipologi = String(data.tipologi_santri ?? data.tipologi ?? "").trim();

    if (!noPeserta && !namaLatin && !nis) return;

    const identifier = noPeserta || namaLatin || `Baris ${rowNumber}`;

    if (!noPeserta) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: "Kolom no_peserta wajib diisi.",
      });
      return;
    }

    if (refs.existingNoPesertaSet?.has(noPeserta)) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `No Peserta "${noPeserta}" sudah terdaftar di database.`,
      });
      return;
    }

    if (seenNoPeserta.has(noPeserta)) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `Duplikat no_peserta "${noPeserta}" di dalam file Excel.`,
      });
      return;
    }
    seenNoPeserta.add(noPeserta);

    if (nis) {
      if (refs.existingNisSet?.has(nis)) {
        invalidRows.push(raw);
        errors.push({
          rowNumber,
          identifier,
          message: `NIS "${nis}" duplikat atau sudah terdaftar di database.`,
        });
        return;
      }
      if (seenNis.has(nis)) {
        invalidRows.push(raw);
        errors.push({
          rowNumber,
          identifier,
          message: `NIS "${nis}" duplikat atau sudah terdaftar di file Excel.`,
        });
        return;
      }
      seenNis.add(nis);
    }

    if (!namaLatin) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: "Kolom nama_latin wajib diisi.",
      });
      return;
    }

    if (rawJk !== "L" && rawJk !== "P") {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `Jenis kelamin "${rawJk}" tidak valid (isi L atau P).`,
      });
      return;
    }

    let kelasId: number | null = null;
    if (rawKelas) {
      const foundId = refs.kelasLookupMap.get(rawKelas.toLowerCase());
      if (foundId === undefined) {
        invalidRows.push(raw);
        errors.push({
          rowNumber,
          identifier,
          message: `Kelas "${rawKelas}" tidak ditemukan di master kelas.`,
        });
        return;
      }
      kelasId = foundId;
    }

    const jkArab = rawJkArab || (rawJk === "L" ? "ذكر" : "أنثى");
    const kelasLabel = rawKelas || "-";

    validRows.push({
      no_peserta: noPeserta,
      nis: nis || null,
      nama_latin: namaLatin,
      nama_arab: namaArab || null,
      jk: rawJk,
      jk_arab: jkArab,
      tempat_lahir: tempatLahir || null,
      tanggal_lahir: tanggalLahir || null,
      asal: asal || null,
      daerah: daerah || null,
      kelas_id: kelasId,
      tipologi_santri: tipologi || null,
      is_active: true,
      preview: {
        nama_kelas: kelasLabel,
        kelas_nama: kelasLabel,
      },
    });
  });

  return {
    isValid: errors.length === 0 && invalidRows.length === 0,
    validRows,
    invalidRows,
    errors,
    summary: {
      totalRows: validRows.length + invalidRows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
  };
}

// ============================================================================
// 2. MODUL GURU PENGAJAR (public.guru_profiles)
// ============================================================================

export interface GuruImportRow {
  nip?: string | null;
  nama_lengkap: string;
  nama_arab?: string | null;
  no_hp?: string | null;
  email?: string | null;
}

export function downloadTemplateGuru() {
  const sampleRows = [
    {
      nip: "198501012010011001",
      nama_lengkap: "Ustadz Ahmad Syafi'i",
      nama_arab: "الأستاذ أحمد شافعي",
      no_hp: "081234567890",
      email: "ahmad.syafii@pesantren.id",
    },
    {
      nip: "199005122015022002",
      nama_lengkap: "Ustadzah Fatimah Azzahra",
      nama_arab: "الأستاذة فاطمة الزهراء",
      no_hp: "082345678901",
      email: "fatimah.azzahra@pesantren.id",
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet["!cols"] = [
    { wch: 22 },
    { wch: 28 },
    { wch: 24 },
    { wch: 18 },
    { wch: 28 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Data_Guru");
  XLSX.writeFile(workbook, "Template_Import_Guru.xlsx");
}

export async function parseGuruSpreadsheet(
  file: File,
  existingNipSet: Set<string> = new Set()
): Promise<ParsePreviewResult<GuruImportRow>> {
  const buffer = await file.arrayBuffer();
  const { rows } = readNormalizedSheetRows(buffer);

  const validRows: GuruImportRow[] = [];
  const invalidRows: Record<string, unknown>[] = [];
  const errors: ParseRowError[] = [];
  const seenNip = new Set<string>();

  rows.forEach(({ rowNumber, data, raw }) => {
    const nip = String(data.nip ?? "").trim();
    const namaLengkap = String(data.nama_lengkap ?? data.nama ?? "").trim();
    const namaArab = String(data.nama_arab ?? "").trim();
    const noHp = String(data.no_hp ?? data.no_telepon ?? data.hp ?? "").trim();
    const email = String(data.email ?? "").trim();

    if (!nip && !namaLengkap && !email) return;

    const identifier = namaLengkap || nip || `Baris ${rowNumber}`;

    if (!namaLengkap) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: "Kolom nama_lengkap wajib diisi.",
      });
      return;
    }

    if (nip) {
      if (seenNip.has(nip) || existingNipSet.has(nip)) {
        invalidRows.push(raw);
        errors.push({
          rowNumber,
          identifier,
          message: `NIP "${nip}" sudah terdaftar atau duplikat di file.`,
        });
        return;
      }
      seenNip.add(nip);
    }

    const rowObj: GuruImportRow = {
      nip: nip || null,
      nama_lengkap: namaLengkap,
      nama_arab: namaArab || null,
      no_hp: noHp || null,
    };
    if (email) {
      rowObj.email = email;
    }

    validRows.push(rowObj);
  });

  return {
    isValid: errors.length === 0 && invalidRows.length === 0,
    validRows,
    invalidRows,
    errors,
    summary: {
      totalRows: validRows.length + invalidRows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
  };
}

// ============================================================================
// 3. MODUL IMPOR NILAI AKHIR MAPEL SEKOLAH UMUM (DAPODIK SMP & SMK)
// ============================================================================

export interface NilaiMapelImportRow {
  santri_id: string;
  mapel_id: number;
  semester_id: number;
  nilai_tulis: number | null;
  nilai_lisan: number | null;
  preview?: {
    no_peserta: string;
    nama_santri: string;
    nama_mapel: string;
    nama_semester: string;
    nilai_akhir: number;
  };
}

export interface NilaiMapelReferences {
  santriLookupMap: Map<string, { id: string; nama_latin: string } | string>;
  umumMapelLookupMap?: Map<string, { id: number; nama_latin: string }>;
  mapelLookupMap?: Map<
    string,
    { id: number; nama_latin?: string; nama_mapel?: string; kategori?: string } | number
  >;
  pondokMapelSet?: Set<string>;
  semesterLookupMap: Map<string, { id: number; label: string } | number>;
  defaultSemester?: { id: number; label: string };
  defaultSemesterId?: number;
}

export function downloadTemplateNilaiMapel() {
  const sampleRows = [
    {
      no_peserta: "2026001",
      nama_santri: "Ahmad Fauzi",
      mata_pelajaran: "Matematika",
      semester: "Genap 2025/2026",
      nilai_akhir: 86,
    },
    {
      no_peserta: "2026001",
      nama_santri: "Ahmad Fauzi",
      mata_pelajaran: "Bahasa Indonesia",
      semester: "Genap 2025/2026",
      nilai_akhir: 88,
    },
    {
      no_peserta: "2026002",
      nama_santri: "Siti Aminah",
      mata_pelajaran: "Bahasa Inggris",
      semester: "Genap 2025/2026",
      nilai_akhir: 90,
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleRows);
  worksheet["!cols"] = [
    { wch: 16 },
    { wch: 26 },
    { wch: 24 },
    { wch: 20 },
    { wch: 14 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Nilai_Umum_Dapodik");
  XLSX.writeFile(workbook, "Template_Import_Nilai_Umum_Dapodik.xlsx");
}

export async function parseNilaiMapelSpreadsheet(
  file: File,
  refs: NilaiMapelReferences
): Promise<ParsePreviewResult<NilaiMapelImportRow>> {
  const buffer = await file.arrayBuffer();
  const { rows } = readNormalizedSheetRows(buffer);

  const validRows: NilaiMapelImportRow[] = [];
  const invalidRows: Record<string, unknown>[] = [];
  const errors: ParseRowError[] = [];

  rows.forEach(({ rowNumber, data, raw }) => {
    const noPeserta = String(data.no_peserta ?? data.nis ?? "").trim();
    const rawMapel = String(
      data.mata_pelajaran ?? data.mapel ?? data.kode_mapel ?? ""
    ).trim();
    const rawSemester = String(data.semester ?? "").trim();
    const hasNilaiAkhir =
      data.nilai_akhir !== "" && data.nilai_akhir !== undefined;
    const rawNilai = hasNilaiAkhir
      ? data.nilai_akhir
      : data.nilai !== "" && data.nilai !== undefined
        ? data.nilai
        : data.nilai_tulis;

    if (!noPeserta && !rawMapel && (rawNilai === "" || rawNilai === undefined)) {
      return;
    }

    const identifier = `${noPeserta || "?"} - ${rawMapel || "?"}`;

    const rawSantri = refs.santriLookupMap.get(noPeserta);
    if (!rawSantri) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `No Peserta "${noPeserta}" tidak ditemukan di data santri aktif.`,
      });
      return;
    }
    const santri =
      typeof rawSantri === "string"
        ? { id: rawSantri, nama_latin: String(data.nama_santri ?? noPeserta) }
        : rawSantri;

    const mapelKey = rawMapel.toLowerCase();
    if (refs.pondokMapelSet?.has(mapelKey)) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `"${rawMapel}" adalah mapel Pondok (diinput manual oleh Guru Mapel, bukan lewat impor Dapodik).`,
      });
      return;
    }

    let mapelId: number | undefined;
    let mapelLabel = rawMapel;

    if (refs.umumMapelLookupMap) {
      const found = refs.umumMapelLookupMap.get(mapelKey);
      if (found) {
        mapelId = found.id;
        mapelLabel = found.nama_latin;
      }
    } else if (refs.mapelLookupMap) {
      const found = refs.mapelLookupMap.get(mapelKey);
      if (typeof found === "number") {
        mapelId = found;
      } else if (found) {
        if (found.kategori === "Pondok") {
          invalidRows.push(raw);
          errors.push({
            rowNumber,
            identifier,
            message: `"${rawMapel}" adalah mapel Pondok (diinput manual oleh Guru Mapel).`,
          });
          return;
        }
        mapelId = found.id;
        mapelLabel = found.nama_latin ?? found.nama_mapel ?? rawMapel;
      }
    }

    if (mapelId === undefined) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `Mata pelajaran umum "${rawMapel}" tidak terdaftar di master mapel kategori Umum.`,
      });
      return;
    }

    let semesterId: number | undefined;
    let semesterLabel = rawSemester || "Semester Aktif";

    if (rawSemester) {
      const foundSem = refs.semesterLookupMap.get(rawSemester.toLowerCase());
      if (typeof foundSem === "number") {
        semesterId = foundSem;
      } else if (foundSem) {
        semesterId = foundSem.id;
        semesterLabel = foundSem.label;
      }
    } else if (refs.defaultSemester) {
      semesterId = refs.defaultSemester.id;
      semesterLabel = refs.defaultSemester.label;
    } else if (refs.defaultSemesterId !== undefined) {
      semesterId = refs.defaultSemesterId;
    }

    if (semesterId === undefined) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `Semester "${rawSemester}" tidak dikenali.`,
      });
      return;
    }

    const nilaiAkhir = Number(rawNilai);
    if (
      rawNilai === "" ||
      rawNilai === null ||
      rawNilai === undefined ||
      Number.isNaN(nilaiAkhir) ||
      nilaiAkhir < 0 ||
      nilaiAkhir > 100
    ) {
      invalidRows.push(raw);
      errors.push({
        rowNumber,
        identifier,
        message: `Nilai akhir "${rawNilai}" tidak valid (harus angka 0–100).`,
      });
      return;
    }

    const rawLisan =
      !hasNilaiAkhir &&
      data.nilai_lisan !== "" &&
      data.nilai_lisan !== undefined &&
      data.nilai_lisan !== null
        ? Number(data.nilai_lisan)
        : null;

    validRows.push({
      santri_id: santri.id,
      mapel_id: mapelId,
      semester_id: semesterId,
      nilai_tulis: Number(nilaiAkhir.toFixed(2)),
      nilai_lisan: rawLisan !== null && !Number.isNaN(rawLisan) ? rawLisan : null,
      preview: {
        no_peserta: noPeserta,
        nama_santri: santri.nama_latin,
        nama_mapel: mapelLabel,
        nama_semester: semesterLabel,
        nilai_akhir: Number(nilaiAkhir.toFixed(2)),
      },
    });
  });

  return {
    isValid: errors.length === 0 && invalidRows.length === 0,
    validRows,
    invalidRows,
    errors,
    summary: {
      totalRows: validRows.length + invalidRows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
  };
}

// ============================================================================
// 4. MODUL EKSPOR REKAPITULASI NILAI AKHIR PONDOK (.xlsx)
// ============================================================================

export interface MasterRekapNilaiItem {
  noPeserta: string;
  namaLatin: string;
  namaArab?: string;
  jk: "L" | "P" | string;
  kelasPondok: string;
  jenjangFormal: "SMP" | "SMK" | string;
  kelasFormal: string;
  semester: string;
  tahunAjaran: string;
  nilaiPondok: Record<string, number>;
  nilaiUmum: Record<string, number>;
  rataRataPondok: number;
  rataRataUmum: number;
  nilaiAkhirGabungan: number;
  predikat: string;
}

export function exportMasterRekapNilai(items: MasterRekapNilaiItem[]) {
  if (items.length === 0) return;

  const pondokSubjects = Array.from(
    new Set(items.flatMap((item) => Object.keys(item.nilaiPondok)))
  );
  const umumSubjects = Array.from(
    new Set(items.flatMap((item) => Object.keys(item.nilaiUmum)))
  );

  const sheetRows = items.map((item, idx) => {
    const baseRow: Record<string, string | number> = {
      No: idx + 1,
      "No. Peserta": item.noPeserta,
      "Nama Santri": item.namaLatin,
      JK: item.jk,
      "Kelas Pondok": item.kelasPondok,
      Jenjang: item.jenjangFormal,
      Semester: `${item.semester} (${item.tahunAjaran})`,
    };

    pondokSubjects.forEach((subj) => {
      baseRow[`[Pondok] ${subj}`] =
        item.nilaiPondok[subj] !== undefined ? item.nilaiPondok[subj] : "-";
    });

    umumSubjects.forEach((subj) => {
      baseRow[`[Umum] ${subj}`] =
        item.nilaiUmum[subj] !== undefined ? item.nilaiUmum[subj] : "-";
    });

    baseRow["Rata-Rata Pondok"] = Number(item.rataRataPondok.toFixed(2));
    baseRow["Rata-Rata Umum"] = Number(item.rataRataUmum.toFixed(2));
    baseRow["Nilai Akhir Gabungan"] = Number(item.nilaiAkhirGabungan.toFixed(2));
    baseRow["Predikat"] = item.predikat;

    return baseRow;
  });

  const worksheet = XLSX.utils.json_to_sheet(sheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Rekap_Nilai_Akhir");

  const safeSemester = items[0].semester.replace(/[^a-zA-Z0-9]/g, "_");
  const safeTahun = items[0].tahunAjaran.replace(/[^a-zA-Z0-9]/g, "_");
  XLSX.writeFile(
    workbook,
    `Rekapitulasi_Nilai_Pondok_${safeSemester}_${safeTahun}.xlsx`
  );
}