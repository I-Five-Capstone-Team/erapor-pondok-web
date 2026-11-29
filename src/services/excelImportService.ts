import { supabase } from '../lib/supabase';
import {
  SantriImportRow,
  GuruImportRow,
  NilaiMapelImportRow,
  MasterRekapNilaiItem,
  exportMasterRekapNilai,
} from '../utils/excelParser';

// ============================================================================
// A. SANTRI (public.santri)
// ============================================================================

export async function fetchSantriImportReferences() {
  const [santriRes, kelasRes] = await Promise.all([
    supabase.from('santri').select('no_peserta, nis'),
    supabase.from('kelas').select('id, nama_kelas'), // Sesuaikan nama kolom kelas di tabel Anda
  ]);

  if (santriRes.error) throw santriRes.error;
  if (kelasRes.error) throw kelasRes.error;

  const existingNoPesertaSet = new Set<string>(
    (santriRes.data ?? []).map((s) => s.no_peserta).filter(Boolean)
  );
  const existingNisSet = new Set<string>(
    (santriRes.data ?? []).map((s) => s.nis).filter(Boolean)
  );

  const kelasLookupMap = new Map<string, number>();
  (kelasRes.data ?? []).forEach((k) => {
    if (k.nama_kelas) {
      kelasLookupMap.set(k.nama_kelas.trim().toLowerCase(), k.id);
    }
  });

  return { existingNoPesertaSet, existingNisSet, kelasLookupMap };
}

export async function saveImportedSantri(rows: SantriImportRow[]) {
  // Hapus properti `preview` agar sesuai dengan kolom tabel public.santri
  const payload = rows.map(({ preview, ...dbFields }) => dbFields);

  const { error } = await supabase
    .from('santri')
    .upsert(payload, { onConflict: 'no_peserta' });

  if (error) throw error;
}

// ============================================================================
// B. GURU PENGAJAR (public.guru_profiles)
// ============================================================================

export async function fetchGuruImportReferences() {
  const { data, error } = await supabase.from('guru_profiles').select('nip');
  if (error) throw error;

  const existingNipSet = new Set<string>(
    (data ?? []).map((g) => g.nip).filter(Boolean)
  );
  return { existingNipSet };
}

export async function saveImportedGuru(rows: GuruImportRow[]) {
  // Catatan: Karena guru_profiles.id merujuk ke auth.users(id),
  // panggil Supabase Edge Function / RPC admin untuk membuat akun auth sekaligus profil guru
  const { error } = await supabase.functions.invoke('bulk-create-guru', {
    body: { gurus: rows },
  });

  if (error) throw error;
}

// ============================================================================
// C. NILAI MATA PELAJARAN (public.nilai_mapel)
// ============================================================================

export async function fetchNilaiMapelReferences() {
  const [santriRes, mapelRes, semesterRes] = await Promise.all([
    supabase.from("santri").select("id, no_peserta, nama_latin"),
    supabase.from("mata_pelajaran").select("id, kode, nama_latin"),
    supabase.from("semester").select("id, semester, tahun_ajaran"),
  ]);

  if (santriRes.error) throw santriRes.error;
  if (mapelRes.error) throw mapelRes.error;
  if (semesterRes.error) throw semesterRes.error;

  const santriLookupMap = new Map<string, { id: string; nama_latin: string }>();
  (santriRes.data ?? []).forEach((s) => {
    santriLookupMap.set(s.no_peserta.trim(), {
      id: s.id,
      nama_latin: s.nama_latin,
    });
  });

  const mapelLookupMap = new Map<string, number>();
  (mapelRes.data ?? []).forEach((m) => {
    if (m.nama_latin) {
      mapelLookupMap.set(m.nama_latin.trim().toLowerCase(), m.id);
    }
  });

  const semesterLookupMap = new Map<string, number>();
  (semesterRes.data ?? []).forEach((sem) => {
    if (sem.semester && sem.tahun_ajaran) {
      semesterLookupMap.set(`${sem.semester}-${sem.tahun_ajaran}`, sem.id);
    }
  });

  return { santriLookupMap, mapelLookupMap, semesterLookupMap };
}

export async function saveImportedNilaiMapel(rows: NilaiMapelImportRow[]) {
  // Hapus properti `preview` agar sesuai dengan kolom tabel public.nilai_mapel
  const payload = rows.map(({ preview, ...dbFields }) => dbFields);

  const { error } = await supabase
    .from('nilai_mapel')
    .upsert(payload, { onConflict: 'santri_id,mapel_id,semester_id' });

  if (error) throw error;
}

// ============================================================================
// D. EKSPOR MASTER REKAPITULASI NILAI
// ============================================================================

export async function handleExportRekapitulasiExcel(records: MasterRekapNilaiItem[]) {
  if (records.length === 0) {
    throw new Error('Belum ada data nilai untuk diekspor.');
  }
  exportMasterRekapNilai(records);
}