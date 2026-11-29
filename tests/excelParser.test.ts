import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  parseSantriSpreadsheet,
  parseGuruSpreadsheet,
  parseNilaiMapelSpreadsheet,
} from '../src/utils/excelParser';

function loadFixtureAsFile(filename: string): File {
  const filePath = path.resolve(process.cwd(), 'tests/fixtures', filename);
  const buffer = fs.readFileSync(filePath);
  const arrayBuffer = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength
  );

  return {
    name: filename,
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: buffer.byteLength,
    lastModified: Date.now(),
    arrayBuffer: async () => arrayBuffer,
  } as unknown as File;
}

describe('Pengujian Modul Excel Parser e-Rapor Pondok', () => {
  const kelasLookupMap = new Map<string, number>([
    ['1 ulya', 1],
    ['2 wustha', 2],
    ['3 wustha', 3],
  ]);

  it('1. Berhasil mem-parse Template_Import_Santri.xlsx sesuai tabel public.santri', async () => {
    const file = loadFixtureAsFile('Template_Import_Santri.xlsx');
    const result = await parseSantriSpreadsheet(file, { kelasLookupMap });

    expect(result.isValid).toBe(true);
    expect(result.summary.validCount).toBe(3);

    expect(result.validRows[0]).toMatchObject({
      no_peserta: '2026001',
      nis: '242510001',
      nama_latin: 'Ahmad Fauzan Al-Ghifari',
      nama_arab: 'أحمد فوزان الغفاري',
      jk: 'L',
      jk_arab: 'ذكر',
      asal: 'Garut',
      daerah: 'غاروت',
      kelas_id: 1,
      tipologi_santri: 'MONDOK',
    });

    // Baris ke-3 NIS dikosongkan -> harus menjadi null (bukan string kosong)
    expect(result.validRows[2].nis).toBeNull();
    expect(result.validRows[2].tipologi_santri).toBe('ANSHOR');
  });

  it('2. Menolak santri jika No Peserta atau NIS sudah ada di database', async () => {
    const file = loadFixtureAsFile('Template_Import_Santri.xlsx');
    const result = await parseSantriSpreadsheet(file, {
      existingNoPesertaSet: new Set(['2026001']),
      existingNisSet: new Set(['242510002']),
      kelasLookupMap,
    });

    expect(result.isValid).toBe(false);
    expect(result.summary.invalidCount).toBe(2);
    expect(result.errors[0].message).toContain('No Peserta "2026001" sudah terdaftar');
    expect(result.errors[1].message).toContain('NIS "242510002" duplikat atau sudah terdaftar');
  });

  it('3. Berhasil mem-parse Template_Import_Guru.xlsx sesuai tabel public.guru_profiles', async () => {
    const file = loadFixtureAsFile('Template_Import_Guru.xlsx');
    const result = await parseGuruSpreadsheet(file);

    expect(result.isValid).toBe(true);
    expect(result.summary.validCount).toBe(3);

    expect(result.validRows[0]).toEqual({
      nip: '198504122010011004',
      nama_lengkap: 'Ust. H. Abdul Hakim, Lc., M.Pd.',
      nama_arab: 'الأستاذ الحاج عبد الحكيم',
      no_hp: '081234567890',
    });

    // Guru tanpa NIP -> harus tersimpan sebagai null
    expect(result.validRows[2].nip).toBeNull();
  });

  it('4. Menolak guru jika NIP duplikat dengan data di database', async () => {
    const file = loadFixtureAsFile('Template_Import_Guru.xlsx');
    const result = await parseGuruSpreadsheet(file, new Set(['198504122010011004']));

    expect(result.isValid).toBe(false);
    expect(result.summary.invalidCount).toBe(1);
    expect(result.errors[0].message).toContain('NIP "198504122010011004"');
  });

  it('5. Memetakan Template_Import_Nilai_Mapel.xlsx ke santri_id, mapel_id, dan semester_id tanpa bentrok ID', async () => {
    const file = loadFixtureAsFile('Template_Import_Nilai_Mapel.xlsx');

    const santriLookupMap = new Map([
      ['2026001', { id: 'uuid-santri-01', nama_latin: 'Ahmad Fauzan Al-Ghifari' }],
      ['2026002', { id: 'uuid-santri-02', nama_latin: 'Siti Aisyah Rahmawati' }],
    ]);

    const mapelLookupMap = new Map<string, number>([
      ['nahwu', 10],
      ['matematika (smk)', 11],
      ['fiqih', 12],
      ['bahasa inggris (smp)', 13],
    ]);

    const semesterLookupMap = new Map<string, number>([
      ['ganjil 2026/2027', 1],
    ]);

    const result = await parseNilaiMapelSpreadsheet(file, {
      santriLookupMap,
      mapelLookupMap,
      semesterLookupMap,
    });

    expect(result.isValid).toBe(true);
    expect(result.summary.validCount).toBe(4);

    // Mapel diniyah (memiliki nilai_tulis dan nilai_lisan)
    expect(result.validRows[0]).toMatchObject({
      santri_id: 'uuid-santri-01',
      mapel_id: 10,
      semester_id: 1,
      nilai_tulis: 88.5,
      nilai_lisan: 90,
    });

    // Mapel sekolah umum SMK (nilai_lisan kosong -> null)
    expect(result.validRows[1]).toMatchObject({
      santri_id: 'uuid-santri-01',
      mapel_id: 11,
      semester_id: 1,
      nilai_tulis: 85,
      nilai_lisan: null,
    });
  });

  it('6. Menolak nilai mapel jika No Peserta tidak ditemukan di master santri', async () => {
    const file = loadFixtureAsFile('Template_Import_Nilai_Mapel.xlsx');

    // Hanya daftarkan 2026001, sehingga baris milik 2026002 harus ditolak
    const santriLookupMap = new Map([
      ['2026001', { id: 'uuid-santri-01', nama_latin: 'Ahmad Fauzan Al-Ghifari' }],
    ]);
    const mapelLookupMap = new Map<string, number>([
      ['nahwu', 10],
      ['matematika (smk)', 11],
      ['fiqih', 12],
      ['bahasa inggris (smp)', 13],
    ]);
    const semesterLookupMap = new Map<string, number>([['ganjil 2026/2027', 1]]);

    const result = await parseNilaiMapelSpreadsheet(file, {
      santriLookupMap,
      mapelLookupMap,
      semesterLookupMap,
    });

    expect(result.isValid).toBe(false);
    expect(result.summary.validCount).toBe(2);
    expect(result.summary.invalidCount).toBe(2);
    expect(result.errors[0].message).toContain('No Peserta "2026002" tidak ditemukan');
  });
});