import { supabase } from "../lib/supabase";
import {
  SantriImportRow,
  GuruImportRow,
  NilaiMapelImportRow,
  MasterRekapNilaiItem,
  exportMasterRekapNilai,
  NilaiMapelReferences,
} from "../utils/excelParser";

// ============================================================================
// A. SANTRI (public.santri)
// ============================================================================

export async function fetchSantriImportReferences() {
  const [santriRes, kelasRes] = await Promise.all([
    supabase.from("santri").select("no_peserta"),
    supabase.from("kelas").select("id, nama_kelas"),
  ]);

  if (santriRes.error) throw santriRes.error;
  if (kelasRes.error) throw kelasRes.error;

  const existingNoPesertaSet = new Set<string>(
    (santriRes.data ?? []).map((s) => s.no_peserta).filter(Boolean),
  );

  const kelasLookupMap = new Map<string, number>();
  (kelasRes.data ?? []).forEach((k) => {
    if (k.nama_kelas) {
      kelasLookupMap.set(k.nama_kelas.trim().toLowerCase(), k.id);
    }
  });

  return { existingNoPesertaSet, kelasLookupMap };
}

export async function saveImportedSantri(rows: SantriImportRow[]) {
  const payload = rows.map((r) => ({
    no_peserta: r.no_peserta,
    nama_latin: r.nama_latin,
    nama_arab: r.nama_arab ?? null,
    jk: r.jk,
    jk_arab: r.jk_arab ?? null,
    asal: r.asal ?? null,
    daerah: r.daerah ?? null,
    kelas_id: r.kelas_id ?? null,
    tipologi_santri: r.tipologi_santri ?? null,
    is_active: r.is_active,
  }));

  const { error } = await supabase
    .from("santri")
    .upsert(payload, { onConflict: "no_peserta" });

  if (error) throw error;
}

// ============================================================================
// B. GURU PENGAJAR (public.guru_profiles)
// ============================================================================

export async function fetchGuruImportReferences() {
  const { data, error } = await supabase.from("guru_profiles").select("nip");
  if (error) throw error;

  const existingNipSet = new Set<string>(
    (data ?? []).map((g) => g.nip).filter(Boolean),
  );
  return { existingNipSet };
}

export async function saveImportedGuru(rows: GuruImportRow[]) {
  // Catatan: Karena guru_profiles.id merujuk ke auth.users(id),
  // panggil Supabase Edge Function / RPC admin untuk membuat akun auth sekaligus profil guru
  const { error } = await supabase.functions.invoke("bulk-create-guru", {
    body: { gurus: rows },
  });

  if (error) throw error;
}

// ============================================================================
// C. IMPOR NILAI AKHIR MAPEL SEKOLAH UMUM (DAPODIK SMP & SMK)
// ============================================================================

export async function fetchNilaiMapelReferences(): Promise<NilaiMapelReferences> {
  const [santriRes, mapelRes, semesterRes] = await Promise.all([
    supabase
      .from("santri")
      .select("id, no_peserta, nama_latin")
      .eq("is_active", true),
    supabase
      .from("mata_pelajaran")
      .select("id, kode, nama_latin, kategori, tingkat, is_active")
      .eq("is_active", true),
    supabase.from("semester").select("*"),
  ]);

  if (santriRes.error) throw santriRes.error;
  if (mapelRes.error) throw mapelRes.error;
  if (semesterRes.error) throw semesterRes.error;

  const santriLookupMap = new Map<string, { id: string; nama_latin: string }>();
  (santriRes.data ?? []).forEach((s) => {
    if (s.no_peserta) {
      santriLookupMap.set(String(s.no_peserta).trim(), {
        id: s.id,
        nama_latin: s.nama_latin,
      });
    }
  });

  const umumMapelLookupMap = new Map<
    string,
    { id: number; nama_latin: string }
  >();
  const pondokMapelSet = new Set<string>();

  (mapelRes.data ?? []).forEach((m) => {
    const id = Number(m.id);
    const namaLatin = String(m.nama_latin ?? "").trim();
    const kode = String(m.kode ?? "").trim();
    const tingkat = String(m.tingkat ?? "").trim();
    const kategori = String(m.kategori ?? "Pondok").trim();
    const displayLabel = tingkat ? `${namaLatin} (${tingkat})` : namaLatin;

    if (kategori === "Umum") {
      if (kode) {
        umumMapelLookupMap.set(kode.toLowerCase(), {
          id,
          nama_latin: displayLabel || kode,
        });
      }
      if (namaLatin) {
        umumMapelLookupMap.set(namaLatin.toLowerCase(), {
          id,
          nama_latin: displayLabel,
        });
        if (tingkat) {
          umumMapelLookupMap.set(`${namaLatin} (${tingkat})`.toLowerCase(), {
            id,
            nama_latin: displayLabel,
          });
          umumMapelLookupMap.set(`${namaLatin} - ${tingkat}`.toLowerCase(), {
            id,
            nama_latin: displayLabel,
          });
        }
      }
    } else {
      if (namaLatin) pondokMapelSet.add(namaLatin.toLowerCase());
      if (kode) pondokMapelSet.add(kode.toLowerCase());
    }
  });

  const semesterLookupMap = new Map<string, { id: number; label: string }>();
  let defaultSemester: { id: number; label: string } | undefined;

  (semesterRes.data ?? []).forEach((sem: Record<string, unknown>) => {
    const id = Number(sem.id);
    const nama = String(sem.semester ?? sem.nama ?? "").trim();
    const tahun = String(sem.tahun_ajaran ?? "").trim();
    const label =
      tahun && nama ? `${nama} ${tahun}` : nama || tahun || `Semester ${id}`;

    if (sem.is_active) {
      defaultSemester = { id, label };
    }
    if (nama) semesterLookupMap.set(nama.toLowerCase(), { id, label });
    if (nama && tahun) {
      semesterLookupMap.set(`${nama} ${tahun}`.toLowerCase(), { id, label });
      semesterLookupMap.set(`${tahun} ${nama}`.toLowerCase(), { id, label });
    }
  });

  return {
    santriLookupMap,
    umumMapelLookupMap,
    pondokMapelSet,
    semesterLookupMap,
    defaultSemester,
  };
}

export async function saveImportedNilaiMapel(rows: NilaiMapelImportRow[]) {
  const payload = rows.map(({ preview, ...dbFields }) => dbFields);

  const { error } = await supabase
    .from("nilai_mapel")
    .upsert(payload, { onConflict: "santri_id,mapel_id,semester_id" });

  if (error) throw error;
}

// ============================================================================
// D. EKSPOR REKAPITULASI NILAI AKHIR PONDOK (.xlsx)
// ============================================================================

function tentukanPredikat(nilai: number): string {
  if (nilai >= 90) return "Mumtaz (A)";
  if (nilai >= 80) return "Jayyid Jiddan (B)";
  if (nilai >= 70) return "Jayyid (C)";
  if (nilai >= 60) return "Maqbul (D)";
  return "Rasib (E)";
}

export async function exportRekapitulasiNilaiSemester(
  semesterId?: number,
  kelasId?: number,
): Promise<number> {
  const [semRes, kelasRes, mapelRes, santriRes] = await Promise.all([
    supabase.from("semester").select("*"),
    supabase.from("kelas").select("id, nama_kelas"),
    supabase
      .from("mata_pelajaran")
      .select("id, kode, nama_latin, kategori, tingkat, is_active")
      .eq("is_active", true),
    kelasId
      ? supabase
          .from("santri")
          .select("id, no_peserta, nama_latin, nama_arab, jk, kelas_id")
          .eq("is_active", true)
          .eq("kelas_id", kelasId)
          .order("no_peserta", { ascending: true })
      : supabase
          .from("santri")
          .select("id, no_peserta, nama_latin, nama_arab, jk, kelas_id")
          .eq("is_active", true)
          .order("no_peserta", { ascending: true }),
  ]);

  if (semRes.error) throw semRes.error;
  if (kelasRes.error) throw kelasRes.error;
  if (mapelRes.error) throw mapelRes.error;
  if (santriRes.error) throw santriRes.error;

  const semesters = semRes.data ?? [];
  const targetSem = semesterId
    ? semesters.find((s) => Number(s.id) === semesterId)
    : (semesters.find((s) => s.is_active) ?? semesters[0]);

  if (!targetSem) {
    throw new Error("Data semester tidak ditemukan.");
  }

  const students = santriRes.data ?? [];
  if (students.length === 0) {
    throw new Error("Belum ada data santri aktif untuk diekspor.");
  }

  const { data: gradesData, error: gradesErr } = await supabase
    .from("nilai_mapel")
    .select(
      "santri_id, mapel_id, nilai_tulis, nilai_lisan, nilai_akhir_asli, nilai_akhir_display",
    )
    .eq("semester_id", Number(targetSem.id));

  if (gradesErr) throw gradesErr;

  const kelasMap = new Map<number, string>(
    (kelasRes.data ?? []).map((k) => [
      Number(k.id),
      String(k.nama_kelas ?? "-"),
    ]),
  );
  const mapelMap = new Map((mapelRes.data ?? []).map((m) => [Number(m.id), m]));

  const rekapItems: MasterRekapNilaiItem[] = students.map((santri) => {
    const santriGrades = (gradesData ?? []).filter(
      (g) => g.santri_id === santri.id,
    );
    const nilaiPondok: Record<string, number> = {};
    const nilaiUmum: Record<string, number> = {};

    santriGrades.forEach((g) => {
      const mapel = mapelMap.get(Number(g.mapel_id));
      if (!mapel) return;

      const rawNilai =
        g.nilai_akhir_display ??
        g.nilai_akhir_asli ??
        g.nilai_tulis ??
        g.nilai_lisan;

      if (rawNilai === null || rawNilai === undefined) return;
      const nilaiAkhir = Number(Number(rawNilai).toFixed(2));

      const namaMapel = String(mapel.nama_latin ?? mapel.kode ?? "Mapel");
      if (mapel.kategori === "Umum") {
        nilaiUmum[namaMapel] = nilaiAkhir;
      } else {
        nilaiPondok[namaMapel] = nilaiAkhir;
      }
    });

    const arrPondok = Object.values(nilaiPondok);
    const arrUmum = Object.values(nilaiUmum);

    const rataRataPondok =
      arrPondok.length > 0
        ? arrPondok.reduce((a, b) => a + b, 0) / arrPondok.length
        : 0;
    const rataRataUmum =
      arrUmum.length > 0
        ? arrUmum.reduce((a, b) => a + b, 0) / arrUmum.length
        : 0;

    const nilaiAkhirGabungan =
      arrPondok.length > 0 && arrUmum.length > 0
        ? (rataRataPondok + rataRataUmum) / 2
        : arrPondok.length > 0
          ? rataRataPondok
          : rataRataUmum;

    const namaKelas = santri.kelas_id
      ? (kelasMap.get(Number(santri.kelas_id)) ?? "-")
      : "-";
    const isSmk =
      namaKelas.toUpperCase().includes("SMK") ||
      namaKelas.toUpperCase().includes("ULYA");

    return {
      noPeserta: santri.no_peserta,
      namaLatin: santri.nama_latin,
      namaArab: santri.nama_arab ?? undefined,
      jk: santri.jk ?? "L",
      kelasPondok: namaKelas,
      jenjangFormal: isSmk ? "SMK" : "SMP",
      kelasFormal: namaKelas,
      semester: String(targetSem.semester ?? "-"),
      tahunAjaran: String(targetSem.tahun_ajaran ?? "-"),
      nilaiPondok,
      nilaiUmum,
      rataRataPondok,
      rataRataUmum,
      nilaiAkhirGabungan,
      predikat: tentukanPredikat(nilaiAkhirGabungan),
    };
  });

  exportMasterRekapNilai(rekapItems);
  return rekapItems.length;
}
