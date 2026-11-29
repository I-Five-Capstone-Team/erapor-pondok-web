import * as XLSX from 'xlsx';

// ============================================================================
// 1. TIPE DATA & INTERFACES (SESUAI SKEMA DATABASE SUPABASE)
// ============================================================================

export type JenisKelamin = 'L' | 'P';
export type JenisKelaminArab = 'ذكر' | 'أنثى';
export type TipologiSantri = 'MONDOK' | 'ANSHOR';

export interface RowValidationError {
  rowNumber: number;
  identifier: string;
  field: string;
  message: string;
}

export interface ParsePreviewResult<T> {
  isValid: boolean;
  headersDetected: string[];
  validRows: T[];
  invalidRows: Array<{
    rowNumber: number;
    rawData: Record<string, unknown>;
    errors: string[];
  }>;
  errors: RowValidationError[];
  summary: {
    totalRows: number;
    validCount: number;
    invalidCount: number;
  };
}

/** Sesuai tabel public.santri */
export interface SantriImportRow {
  no_peserta: string;
  nis: string | null;
  nama_latin: string;
  nama_arab: string | null;
  jk: JenisKelamin;
  jk_arab: JenisKelaminArab;
  asal: string | null;
  daerah: string | null; // Versi bahasa Arab dari kolom asal
  kelas_id: number | null;
  tipologi_santri: TipologiSantri;
  preview?: {
    kelas_nama: string;
  };
}

/** Sesuai tabel public.guru_profiles */
export interface GuruImportRow {
  nip: string | null;
  nama_lengkap: string;
  nama_arab: string | null;
  no_hp: string | null;
}

/** Sesuai tabel public.nilai_mapel */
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
  };
}

/** Data untuk ekspor master rekapitulasi nilai akhir pondok */
export interface MasterRekapNilaiItem {
  noPeserta: string;
  namaLatin: string;
  namaArab?: string;
  jk: JenisKelamin;
  kelasPondok: string;
  jenjangFormal: 'SMP' | 'SMK';
  kelasFormal: string;
  semester: string;
  tahunAjaran: string;
  nilaiPondok: Record<string, number>;
  nilaiUmum: Record<string, number>;
  rataRataPondok: number;
  rataRataUmum: number;
  nilaiAkhirGabungan: number;
  predikat: string;
  peringkat?: number;
}

// ============================================================================
// 2. HELPER INTERNAL (PEMBACAAN SPREADSHEET & DETEKSI HEADER OTOMATIS)
// ============================================================================

const normalizeKey = (val: unknown): string =>
  String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

async function readSheetWithAutoHeader(
  file: File,
  requiredSignatureColumns: string[]
): Promise<{
  headers: string[];
  rows: Array<{ rowNumber: number; data: Record<string, unknown> }>;
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', codepage: 65001 });
  const firstSheetName = workbook.SheetNames[0];

  if (!firstSheetName) {
    throw new Error('File spreadsheet kosong atau tidak memiliki worksheet.');
  }

  const worksheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    throw new Error('Tidak ditemukan data di dalam file spreadsheet.');
  }

  const normalizedSignatures = requiredSignatureColumns.map(normalizeKey);
  let headerRowIndex = -1;

  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const rowCells = (matrix[i] || []).map(normalizeKey);
    const allMatched = normalizedSignatures.every((sig) => rowCells.includes(sig));
    if (allMatched) {
      headerRowIndex = i;
      break;
    }
  }

  if (headerRowIndex === -1) {
    throw new Error(
      `Format kolom template tidak sesuai. Pastikan header wajib tersedia: ${requiredSignatureColumns.join(', ')}`
    );
  }

  const rawHeaders = (matrix[headerRowIndex] || []).map((h) => String(h ?? '').trim());
  const rows: Array<{ rowNumber: number; data: Record<string, unknown> }> = [];

  for (let r = headerRowIndex + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || [];
    const isCompletelyEmpty = rowArr.every((cell) => String(cell ?? '').trim() === '');
    if (isCompletelyEmpty) continue;

    const record: Record<string, unknown> = {};
    rawHeaders.forEach((header, colIdx) => {
      if (header) {
        record[header] = rowArr[colIdx] ?? '';
      }
    });

    rows.push({
      rowNumber: r + 1,
      data: record,
    });
  }

  return { headers: rawHeaders.filter(Boolean), rows };
}

function getFieldByAlias(row: Record<string, unknown>, aliases: string[]): string {
  const normalizedAliases = aliases.map(normalizeKey);
  for (const [key, value] of Object.entries(row)) {
    if (normalizedAliases.includes(normalizeKey(key))) {
      return String(value ?? '').trim();
    }
  }
  return '';
}

// ============================================================================
// 3. PARSER & TEMPLATE SANTRI (public.santri)
// ============================================================================

export async function parseSantriSpreadsheet(
  file: File,
  options: {
    existingNoPesertaSet?: Set<string>;
    existingNisSet?: Set<string>;
    kelasLookupMap?: Map<string, number>; // key: nama_kelas.toLowerCase(), value: kelas.id
  } = {}
): Promise<ParsePreviewResult<SantriImportRow>> {
  const {
    existingNoPesertaSet = new Set(),
    existingNisSet = new Set(),
    kelasLookupMap = new Map(),
  } = options;

  const requiredHeaders = ['No Peserta', 'Nama Latin', 'JK'];
  const { headers, rows } = await readSheetWithAutoHeader(file, requiredHeaders);

  const validRows: SantriImportRow[] = [];
  const invalidRows: Array<{
    rowNumber: number;
    rawData: Record<string, unknown>;
    errors: string[];
  }> = [];
  const errors: RowValidationError[] = [];

  const seenNoPeserta = new Set<string>();
  const seenNis = new Set<string>();

  for (const { rowNumber, data } of rows) {
    const rowErrors: string[] = [];

    const noPeserta = getFieldByAlias(data, ['No Peserta', 'No. Peserta', 'no_peserta']);
    const nisRaw = getFieldByAlias(data, ['NIS', 'nis']);
    const namaLatin = getFieldByAlias(data, ['Nama Latin', 'nama_latin', 'Nama Santri']);
    const namaArabRaw = getFieldByAlias(data, ['Nama Arab', 'nama_arab']);
    const jkRaw = getFieldByAlias(data, ['JK', 'jk', 'Jenis Kelamin']).toUpperCase();
    const jkArabRaw = getFieldByAlias(data, ['JK Arab', 'jk_arab']);
    const asalRaw = getFieldByAlias(data, ['Asal', 'asal']);
    const daerahArabRaw = getFieldByAlias(data, ['Daerah', 'daerah']);
    const kelasNama = getFieldByAlias(data, ['Kelas', 'kelas']);
    const tipologiRaw = getFieldByAlias(data, [
      'Tipologi Santri',
      'tipologi_santri',
      'Tipologi',
    ]).toUpperCase();

    if (!noPeserta) {
      rowErrors.push('No Peserta wajib diisi.');
    } else if (noPeserta.length > 100) {
      rowErrors.push('No Peserta maksimal 100 karakter.');
    } else if (seenNoPeserta.has(noPeserta)) {
      rowErrors.push(`Duplikat No Peserta "${noPeserta}" di dalam file.`);
    } else if (existingNoPesertaSet.has(noPeserta)) {
      rowErrors.push(`No Peserta "${noPeserta}" sudah terdaftar di database.`);
    }

    if (nisRaw) {
      if (nisRaw.length > 30) {
        rowErrors.push('NIS maksimal 30 karakter.');
      } else if (seenNis.has(nisRaw) || existingNisSet.has(nisRaw)) {
        rowErrors.push(`NIS "${nisRaw}" duplikat atau sudah terdaftar.`);
      }
      seenNis.add(nisRaw);
    }

    if (!namaLatin) {
      rowErrors.push('Nama Latin wajib diisi.');
    } else if (namaLatin.length > 150) {
      rowErrors.push('Nama Latin maksimal 150 karakter.');
    }

    if (jkRaw !== 'L' && jkRaw !== 'P') {
      rowErrors.push(`JK "${jkRaw}" tidak valid (harus L atau P).`);
    }

    if (jkArabRaw && jkArabRaw !== 'ذكر' && jkArabRaw !== 'أنثى') {
      rowErrors.push(`JK Arab "${jkArabRaw}" tidak valid (harus ذكر atau أنثى).`);
    }

    const tipologi: TipologiSantri =
      tipologiRaw === '' ? 'MONDOK' : (tipologiRaw as TipologiSantri);
    if (tipologi !== 'MONDOK' && tipologi !== 'ANSHOR') {
      rowErrors.push(
        `Tipologi Santri "${tipologiRaw}" tidak valid (harus MONDOK atau ANSHOR).`
      );
    }

    let kelasId: number | null = null;
    if (kelasNama) {
      if (kelasLookupMap.size > 0) {
        const matchedId = kelasLookupMap.get(kelasNama.toLowerCase());
        if (matchedId === undefined) {
          rowErrors.push(`Kelas "${kelasNama}" tidak ditemukan di master tabel kelas.`);
        } else {
          kelasId = matchedId;
        }
      } else if (!Number.isNaN(Number(kelasNama))) {
        kelasId = Number(kelasNama);
      }
    }

    if (noPeserta) seenNoPeserta.add(noPeserta);

    if (rowErrors.length > 0) {
      invalidRows.push({ rowNumber, rawData: data, errors: rowErrors });
      rowErrors.forEach((msg) =>
        errors.push({
          rowNumber,
          identifier: noPeserta || `Baris ${rowNumber}`,
          field: 'Santri',
          message: msg,
        })
      );
    } else {
      const jk = jkRaw as JenisKelamin;
      const resolvedJkArab: JenisKelaminArab =
        jkArabRaw === 'ذكر' || jkArabRaw === 'أنثى'
          ? jkArabRaw
          : jk === 'L'
            ? 'ذكر'
            : 'أنثى';

      validRows.push({
        no_peserta: noPeserta,
        nis: nisRaw || null,
        nama_latin: namaLatin,
        nama_arab: namaArabRaw || null,
        jk,
        jk_arab: resolvedJkArab,
        asal: asalRaw || null,
        daerah: daerahArabRaw || null,
        kelas_id: kelasId,
        tipologi_santri: tipologi,
        preview: {
          kelas_nama: kelasNama || '-',
        },
      });
    }
  }

  return {
    isValid: invalidRows.length === 0 && validRows.length > 0,
    headersDetected: headers,
    validRows,
    invalidRows,
    errors,
    summary: {
      totalRows: rows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
  };
}

export function downloadTemplateSantri(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['No Peserta', 'NIS', 'Nama Latin', 'Nama Arab', 'JK', 'JK Arab', 'Asal', 'Daerah', 'Kelas', 'Tipologi Santri'],
  ]);
  ws['!cols'] = [
    { wch: 14 }, { wch: 14 }, { wch: 28 }, { wch: 26 }, { wch: 6 },
    { wch: 10 }, { wch: 18 }, { wch: 20 }, { wch: 14 }, { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Data_Santri');
  XLSX.writeFile(wb, 'Template_Import_Santri.xlsx');
}

// ============================================================================
// 4. PARSER & TEMPLATE GURU PENGAJAR (public.guru_profiles)
// ============================================================================

export async function parseGuruSpreadsheet(
  file: File,
  existingNipSet: Set<string> = new Set()
): Promise<ParsePreviewResult<GuruImportRow>> {
  const requiredHeaders = ['Nama Lengkap'];
  const { headers, rows } = await readSheetWithAutoHeader(file, requiredHeaders);

  const validRows: GuruImportRow[] = [];
  const invalidRows: Array<{
    rowNumber: number;
    rawData: Record<string, unknown>;
    errors: string[];
  }> = [];
  const errors: RowValidationError[] = [];
  const seenNip = new Set<string>();

  for (const { rowNumber, data } of rows) {
    const rowErrors: string[] = [];

    const nipRaw = getFieldByAlias(data, ['NIP', 'nip', 'NIP / NUPTK']);
    const namaLengkap = getFieldByAlias(data, [
      'Nama Lengkap',
      'nama_lengkap',
      'Nama Lengkap & Gelar',
      'Nama Guru',
    ]);
    const namaArabRaw = getFieldByAlias(data, ['Nama Arab', 'nama_arab']);
    const noHpRaw = getFieldByAlias(data, ['No HP', 'no_hp', 'No. HP', 'Telepon']);

    if (nipRaw) {
      if (nipRaw.length > 30) {
        rowErrors.push('NIP maksimal 30 karakter.');
      } else if (seenNip.has(nipRaw) || existingNipSet.has(nipRaw)) {
        rowErrors.push(`NIP "${nipRaw}" duplikat atau sudah terdaftar di database.`);
      }
      seenNip.add(nipRaw);
    }

    if (!namaLengkap) {
      rowErrors.push('Nama Lengkap wajib diisi.');
    } else if (namaLengkap.length > 150) {
      rowErrors.push('Nama Lengkap maksimal 150 karakter.');
    }

    if (noHpRaw && noHpRaw.length > 20) {
      rowErrors.push('No HP maksimal 20 karakter.');
    }

    if (rowErrors.length > 0) {
      invalidRows.push({ rowNumber, rawData: data, errors: rowErrors });
      rowErrors.forEach((msg) =>
        errors.push({
          rowNumber,
          identifier: nipRaw || namaLengkap || `Baris ${rowNumber}`,
          field: 'Guru',
          message: msg,
        })
      );
    } else {
      validRows.push({
        nip: nipRaw || null,
        nama_lengkap: namaLengkap,
        nama_arab: namaArabRaw || null,
        no_hp: noHpRaw || null,
      });
    }
  }

  return {
    isValid: invalidRows.length === 0 && validRows.length > 0,
    headersDetected: headers,
    validRows,
    invalidRows,
    errors,
    summary: {
      totalRows: rows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
  };
}

export function downloadTemplateGuru(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['NIP', 'Nama Lengkap', 'Nama Arab', 'No HP'],
  ]);
  ws['!cols'] = [{ wch: 22 }, { wch: 32 }, { wch: 28 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Data_Guru');
  XLSX.writeFile(wb, 'Template_Import_Guru.xlsx');
}

// ============================================================================
// 5. PARSER & TEMPLATE NILAI MATA PELAJARAN (public.nilai_mapel)
// ============================================================================

export async function parseNilaiMapelSpreadsheet(
  file: File,
  options: {
    santriLookupMap: Map<string, { id: string; nama_latin: string }>; // key: no_peserta
    mapelLookupMap: Map<string, number>; // key: nama_mapel.toLowerCase()
    semesterLookupMap: Map<string, number>; // key: nama_semester.toLowerCase()
    defaultSemesterId?: number; // Cadangan jika semester dipilih via dropdown UI
  }
): Promise<ParsePreviewResult<NilaiMapelImportRow>> {
  const { santriLookupMap, mapelLookupMap, semesterLookupMap, defaultSemesterId } = options;

  const requiredHeaders = ['No Peserta', 'Mata Pelajaran'];
  const { headers, rows } = await readSheetWithAutoHeader(file, requiredHeaders);

  const validRows: NilaiMapelImportRow[] = [];
  const invalidRows: Array<{
    rowNumber: number;
    rawData: Record<string, unknown>;
    errors: string[];
  }> = [];
  const errors: RowValidationError[] = [];

  const seenCompositeKeys = new Set<string>();

  const parseScore = (raw: string, label: string, rowErrs: string[]): number | null => {
    if (raw === '' || raw === '-') return null;
    const num = Number(raw.replace(',', '.'));
    if (Number.isNaN(num) || num < 0 || num > 100) {
      rowErrs.push(`${label} "${raw}" tidak valid (harus angka 0–100).`);
      return null;
    }
    return Number(num.toFixed(2));
  };

  for (const { rowNumber, data } of rows) {
    const rowErrors: string[] = [];

    const noPeserta = getFieldByAlias(data, ['No Peserta', 'No. Peserta', 'no_peserta']);
    const mapelNama = getFieldByAlias(data, ['Mata Pelajaran', 'Mapel', 'mata_pelajaran']);
    const semesterNama = getFieldByAlias(data, ['Semester', 'semester']);
    const tulisRaw = getFieldByAlias(data, ['Nilai Tulis', 'nilai_tulis', 'Tulis']);
    const lisanRaw = getFieldByAlias(data, ['Nilai Lisan', 'nilai_lisan', 'Lisan']);

    const matchedSantri = noPeserta ? santriLookupMap.get(noPeserta) : undefined;
    if (!noPeserta) {
      rowErrors.push('No Peserta wajib diisi.');
    } else if (!matchedSantri) {
      rowErrors.push(`No Peserta "${noPeserta}" tidak ditemukan di tabel santri.`);
    }

    const matchedMapelId = mapelNama ? mapelLookupMap.get(mapelNama.toLowerCase()) : undefined;
    if (!mapelNama) {
      rowErrors.push('Mata Pelajaran wajib diisi.');
    } else if (matchedMapelId === undefined) {
      rowErrors.push(`Mata Pelajaran "${mapelNama}" tidak ditemukan di master mata_pelajaran.`);
    }

    let resolvedSemesterId: number | undefined = defaultSemesterId;
    if (semesterNama) {
      resolvedSemesterId = semesterLookupMap.get(semesterNama.toLowerCase());
      if (resolvedSemesterId === undefined) {
        rowErrors.push(`Semester "${semesterNama}" tidak ditemukan di master semester.`);
      }
    } else if (resolvedSemesterId === undefined) {
      rowErrors.push('Semester wajib diisi pada file Excel atau dipilih pada filter halaman.');
    }

    const nilaiTulis = parseScore(tulisRaw, 'Nilai Tulis', rowErrors);
    const nilaiLisan = parseScore(lisanRaw, 'Nilai Lisan', rowErrors);

    if (nilaiTulis === null && nilaiLisan === null) {
      rowErrors.push('Minimal salah satu dari Nilai Tulis atau Nilai Lisan harus diisi.');
    }

    if (matchedSantri && matchedMapelId !== undefined && resolvedSemesterId !== undefined) {
      const compositeKey = `${matchedSantri.id}::${matchedMapelId}::${resolvedSemesterId}`;
      if (seenCompositeKeys.has(compositeKey)) {
        rowErrors.push(
          `Duplikat baris nilai untuk No Peserta "${noPeserta}" pada mapel "${mapelNama}" di semester yang sama.`
        );
      }
      seenCompositeKeys.add(compositeKey);
    }

    if (
      rowErrors.length > 0 ||
      !matchedSantri ||
      matchedMapelId === undefined ||
      resolvedSemesterId === undefined
    ) {
      invalidRows.push({ rowNumber, rawData: data, errors: rowErrors });
      rowErrors.forEach((msg) =>
        errors.push({
          rowNumber,
          identifier: noPeserta || `Baris ${rowNumber}`,
          field: 'Nilai Mapel',
          message: msg,
        })
      );
    } else {
      validRows.push({
        santri_id: matchedSantri.id,
        mapel_id: matchedMapelId,
        semester_id: resolvedSemesterId,
        nilai_tulis: nilaiTulis,
        nilai_lisan: nilaiLisan,
        preview: {
          no_peserta: noPeserta,
          nama_santri: matchedSantri.nama_latin,
          nama_mapel: mapelNama,
          nama_semester: semesterNama || `ID ${resolvedSemesterId}`,
        },
      });
    }
  }

  return {
    isValid: invalidRows.length === 0 && validRows.length > 0,
    headersDetected: headers,
    validRows,
    invalidRows,
    errors,
    summary: {
      totalRows: rows.length,
      validCount: validRows.length,
      invalidCount: invalidRows.length,
    },
  };
}

export function downloadTemplateNilaiMapel(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['No Peserta', 'Nama Santri', 'Mata Pelajaran', 'Semester', 'Nilai Tulis', 'Nilai Lisan'],
  ]);
  ws['!cols'] = [{ wch: 14 }, { wch: 28 }, { wch: 24 }, { wch: 18 }, { wch: 14 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Nilai_Mapel');
  XLSX.writeFile(wb, 'Template_Import_Nilai_Mapel.xlsx');
}

// ============================================================================
// 6. EKSPOR MASTER REKAPITULASI NILAI AKHIR PONDOK (.XLSX)
// ============================================================================

export function exportMasterRekapNilai(
  records: MasterRekapNilaiItem[],
  fileName = `Master_Rekapitulasi_Nilai_Pondok_${new Date().toISOString().slice(0, 10)}.xlsx`
): void {
  const wb = XLSX.utils.book_new();

  const sortedRecords = [...records]
    .sort((a, b) => b.nilaiAkhirGabungan - a.nilaiAkhirGabungan)
    .map((item, idx) => ({ ...item, peringkat: idx + 1 }));

  const allMapelPondok = Array.from(
    new Set(sortedRecords.flatMap((r) => Object.keys(r.nilaiPondok)))
  );
  const allMapelUmum = Array.from(
    new Set(sortedRecords.flatMap((r) => Object.keys(r.nilaiUmum)))
  );

  // Sheet 1: Rekapitulasi Master Gabungan
  const masterRows = sortedRecords.map((r) => ({
    Peringkat: r.peringkat,
    'No Peserta': r.noPeserta,
    'Nama Santri (Latin)': r.namaLatin,
    'Nama Santri (Arab)': r.namaArab || '-',
    JK: r.jk,
    'Kelas Pondok': r.kelasPondok,
    'Jenjang Formal': r.jenjangFormal,
    'Kelas Formal': r.kelasFormal,
    Semester: r.semester,
    'Tahun Ajaran': r.tahunAjaran,
    'Rata-rata Diniyah/Pondok': Number(r.rataRataPondok.toFixed(2)),
    'Rata-rata Sekolah Umum': Number(r.rataRataUmum.toFixed(2)),
    'Nilai Akhir Gabungan': Number(r.nilaiAkhirGabungan.toFixed(2)),
    Predikat: r.predikat,
  }));
  const wsMaster = XLSX.utils.json_to_sheet(masterRows);
  XLSX.utils.book_append_sheet(wb, wsMaster, 'Rekapitulasi_Master');

  // Sheet 2: Rincian Nilai Diniyah / Kepesantrenan
  const pondokRows = sortedRecords.map((r) => {
    const mapelObj: Record<string, string | number> = {
      'No Peserta': r.noPeserta,
      'Nama Santri': r.namaLatin,
      'Kelas Pondok': r.kelasPondok,
    };
    allMapelPondok.forEach((m) => {
      mapelObj[m] = r.nilaiPondok[m] ?? '-';
    });
    mapelObj['Rata-rata Pondok'] = Number(r.rataRataPondok.toFixed(2));
    return mapelObj;
  });
  const wsPondok = XLSX.utils.json_to_sheet(pondokRows);
  XLSX.utils.book_append_sheet(wb, wsPondok, 'Rincian_Nilai_Pondok');

  // Sheet 3: Rincian Nilai Mapel Sekolah Umum (SMP & SMK)
  const umumRows = sortedRecords.map((r) => {
    const mapelObj: Record<string, string | number> = {
      'No Peserta': r.noPeserta,
      'Nama Santri': r.namaLatin,
      Jenjang: r.jenjangFormal,
      'Kelas Formal': r.kelasFormal,
    };
    allMapelUmum.forEach((m) => {
      mapelObj[m] = r.nilaiUmum[m] ?? '-';
    });
    mapelObj['Rata-rata Umum'] = Number(r.rataRataUmum.toFixed(2));
    return mapelObj;
  });
  const wsUmum = XLSX.utils.json_to_sheet(umumRows);
  XLSX.utils.book_append_sheet(wb, wsUmum, 'Rincian_Nilai_Umum');

  XLSX.writeFile(wb, fileName);
}