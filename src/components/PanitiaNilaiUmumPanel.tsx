import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { ImportExcelModal } from "./ImportExcelModal";
import {
  downloadTemplateNilaiMapel,
  parseNilaiMapelSpreadsheet,
  type NilaiMapelImportRow,
} from "../utils/excelParser";
import {
  exportRekapitulasiNilaiSemester,
  fetchNilaiMapelReferences,
  saveImportedNilaiMapel,
} from "../services/excelImportService";

const PAGE_SIZE = 15;

type SemesterOption = {
  id: number;
  semester: string | null;
  tahun_ajaran: string;
  is_active: boolean | null;
};

type KelasOption = {
  id: number;
  nama_kelas: string;
};

type MapelUmumOption = {
  id: number;
  kode: string;
  nama_latin: string;
  tingkat: string | null;
};

type SantriOption = {
  id: string;
  no_peserta: string;
  nama_latin: string;
  kelas_id: number | null;
};

type NilaiUmumRecord = {
  id: number;
  santri_id: string;
  mapel_id: number;
  semester_id: number;
  nilai_tulis: number | null;
  nilai_akhir_asli: number | null;
  nilai_akhir_display: number | null;
};

type StatusFilter = "all" | "filled" | "empty";

export default function PanitiaNilaiUmumPanel() {
  const [semesters, setSemesters] = useState<SemesterOption[]>([]);
  const [semesterId, setSemesterId] = useState("");
  const [classes, setClasses] = useState<KelasOption[]>([]);
  const [umumSubjects, setUmumSubjects] = useState<MapelUmumOption[]>([]);
  const [students, setStudents] = useState<SantriOption[]>([]);
  const [grades, setGrades] = useState<NilaiUmumRecord[]>([]);

  const [classFilter, setClassFilter] = useState("");
  const [mapelFilter, setMapelFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // 1. Muat referensi master (semester, kelas, mapel Umum, dan seluruh santri aktif)
  useEffect(() => {
    let mounted = true;

    const loadReferences = async () => {
      try {
        const [semRes, kelasRes, mapelRes, santriRes] = await Promise.all([
          supabase
            .from("semester")
            .select("id, semester, tahun_ajaran, is_active")
            .order("id", { ascending: false }),
          supabase
            .from("kelas")
            .select("id, nama_kelas")
            .order("nama_kelas", { ascending: true }),
          supabase
            .from("mata_pelajaran")
            .select("id, kode, nama_latin, tingkat")
            .eq("kategori", "Umum")
            .eq("is_active", true)
            .order("kode", { ascending: true }),
          supabase
            .from("santri")
            .select("id, no_peserta, nama_latin, kelas_id")
            .eq("is_active", true)
            .order("no_peserta", { ascending: true }),
        ]);

        if (!mounted) return;
        if (semRes.error) throw semRes.error;
        if (kelasRes.error) throw kelasRes.error;
        if (mapelRes.error) throw mapelRes.error;
        if (santriRes.error) throw santriRes.error;

        const semData = (semRes.data ?? []) as SemesterOption[];
        setSemesters(semData);
        setSemesterId((current) =>
          current && semData.some((s) => String(s.id) === current)
            ? current
            : String(
                semData.find((s) => s.is_active)?.id ?? semData[0]?.id ?? ""
              )
        );
        setClasses((kelasRes.data ?? []) as KelasOption[]);
        setUmumSubjects((mapelRes.data ?? []) as MapelUmumOption[]);
        setStudents((santriRes.data ?? []) as SantriOption[]);
      } catch (error: unknown) {
        console.error("Gagal memuat referensi nilai mapel umum:", error);
        if (mounted) {
          setErrorMessage(
            "Referensi master semester, kelas, mapel, atau santri gagal dimuat."
          );
        }
      }
    };

    void loadReferences();
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  // 2. Muat data nilai_mapel berdasarkan semester terpilih
  useEffect(() => {
    if (!semesterId) {
      setGrades([]);
      setLoading(false);
      return;
    }

    let mounted = true;

    const loadGrades = async () => {
      setLoading(true);
      setErrorMessage(null);
      try {
        const { data, error } = await supabase
          .from("nilai_mapel")
          .select(
            "id, santri_id, mapel_id, semester_id, nilai_tulis, nilai_akhir_asli, nilai_akhir_display"
          )
          .eq("semester_id", Number(semesterId));

        if (!mounted) return;
        if (error) throw error;
        setGrades((data ?? []) as NilaiUmumRecord[]);
      } catch (error: unknown) {
        console.error("Gagal memuat data nilai mapel umum:", error);
        if (mounted) {
          setErrorMessage("Data nilai mata pelajaran umum gagal dimuat.");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void loadGrades();
    return () => {
      mounted = false;
    };
  }, [semesterId, reloadKey]);

  const kelasMap = useMemo(
    () => new Map(classes.map((k) => [k.id, k.nama_kelas])),
    [classes]
  );

  // Peta pencarian cepat nilai: `${santri_id}_${mapel_id}` -> record nilai
  const gradeLookup = useMemo(() => {
    const map = new Map<string, NilaiUmumRecord>();
    grades.forEach((g) => {
      map.set(`${g.santri_id}_${g.mapel_id}`, g);
    });
    return map;
  }, [grades]);

  // Kolom mapel umum yang ditampilkan (semua mapel umum atau 1 mapel terpilih)
  const displayedSubjects = useMemo(() => {
    if (!mapelFilter) return umumSubjects;
    return umumSubjects.filter((m) => String(m.id) === mapelFilter);
  }, [umumSubjects, mapelFilter]);

  // Susun baris berbasis seluruh santri aktif (1 baris = 1 santri)
  const studentRows = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();

    return students
      .filter((santri) => {
        if (classFilter && String(santri.kelas_id ?? "") !== classFilter) {
          return false;
        }
        if (keyword) {
          const matchNo = santri.no_peserta.toLowerCase().includes(keyword);
          const matchNama = santri.nama_latin.toLowerCase().includes(keyword);
          if (!matchNo && !matchNama) return false;
        }
        return true;
      })
      .map((santri) => {
        const scores: Record<number, NilaiUmumRecord | undefined> = {};
        const numericValues: number[] = [];

        displayedSubjects.forEach((subj) => {
          const rec = gradeLookup.get(`${santri.id}_${subj.id}`);
          scores[subj.id] = rec;

          const val =
            rec?.nilai_akhir_display ??
            rec?.nilai_akhir_asli ??
            rec?.nilai_tulis ??
            null;
          if (val !== null && val !== undefined) {
            numericValues.push(Number(val));
          }
        });

        const filledCount = numericValues.length;
        const average =
          filledCount > 0
            ? Number(
                (
                  numericValues.reduce((sum, n) => sum + n, 0) / filledCount
                ).toFixed(2)
              )
            : null;

        return {
          ...santri,
          kelas_nama:
            santri.kelas_id != null ? kelasMap.get(santri.kelas_id) ?? "-" : "-",
          scores,
          filledCount,
          average,
        };
      })
      .filter((row) => {
        if (statusFilter === "filled") return row.filledCount > 0;
        if (statusFilter === "empty") return row.filledCount === 0;
        return true;
      });
  }, [
    students,
    classFilter,
    searchQuery,
    displayedSubjects,
    gradeLookup,
    kelasMap,
    statusFilter,
  ]);

  const filledStudentCount = useMemo(
    () => studentRows.filter((r) => r.filledCount > 0).length,
    [studentRows]
  );

  const totalPages = Math.max(1, Math.ceil(studentRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(
    () => studentRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [studentRows, safePage]
  );

  const handleExportRekap = async () => {
    setExporting(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      const exportedCount = await exportRekapitulasiNilaiSemester(
        semesterId ? Number(semesterId) : undefined,
        classFilter ? Number(classFilter) : undefined
      );
      setNotice(
        `Berhasil mengekspor rekapitulasi nilai akhir untuk ${exportedCount} santri.`
      );
    } catch (error: unknown) {
      console.error("Gagal mengekspor rekapitulasi nilai:", error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Gagal mengekspor rekapitulasi nilai akhir."
      );
    } finally {
      setExporting(false);
    }
  };

  const singleSelectedSubject =
    mapelFilter && displayedSubjects.length === 1 ? displayedSubjects[0] : null;

  const totalColumnCount = singleSelectedSubject
    ? 6
    : 3 + displayedSubjects.length + 2;

  return (
    <section className="admin-panel">
      <div className="admin-panel-heading">
        <div>
          <h3>Nilai Mapel Umum (Dapodik SMP & SMK)</h3>
          <p>
            Impor nilai akhir sekolah umum dari operator Dapodik dan unduh
            rekapitulasi nilai akhir semesteran.
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleExportRekap}
            disabled={exporting || loading}
          >
            {exporting ? "Mengekspor..." : "Ekspor Rekapitulasi (.xlsx)"}
          </button>

          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setImportOpen(true);
              setErrorMessage(null);
              setNotice(null);
            }}
          >
            Impor Nilai Umum (Excel)
          </button>
        </div>
      </div>

      {errorMessage && (
        <p className="admin-feedback error" role="alert">
          {errorMessage}
        </p>
      )}
      {notice && (
        <p className="admin-feedback success" role="status">
          {notice}
        </p>
      )}

      <div className="admin-filters">
        <label>
          <span>Semester</span>
          <select
            value={semesterId}
            onChange={(e) => {
              setSemesterId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Pilih semester</option>
            {semesters.map((sem) => (
              <option key={sem.id} value={sem.id}>
                {sem.tahun_ajaran} · {sem.semester ?? "-"}
                {sem.is_active ? " (Aktif)" : ""}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Filter Kelas</span>
          <select
            value={classFilter}
            onChange={(e) => {
              setClassFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua kelas</option>
            {classes.map((kelas) => (
              <option key={kelas.id} value={kelas.id}>
                {kelas.nama_kelas}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Mapel Umum</span>
          <select
            value={mapelFilter}
            onChange={(e) => {
              setMapelFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua mapel umum (Leger)</option>
            {umumSubjects.map((mapel) => (
              <option key={mapel.id} value={mapel.id}>
                {mapel.kode} · {mapel.nama_latin}
                {mapel.tingkat ? ` (${mapel.tingkat})` : ""}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Status Nilai</span>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as StatusFilter);
              setPage(1);
            }}
          >
            <option value="all">Semua santri</option>
            <option value="filled">Sudah ada nilai</option>
            <option value="empty">Belum diimpor</option>
          </select>
        </label>

        <label>
          <span>Cari Santri</span>
          <input
            type="search"
            placeholder="No. peserta atau nama..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>

      {!loading && (
        <p className="admin-hint">
          Menampilkan <strong>{studentRows.length}</strong> santri aktif (
          <strong>{filledStudentCount}</strong> sudah memiliki nilai umum,{" "}
          <strong>{studentRows.length - filledStudentCount}</strong> belum
          diimpor).
        </p>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            {singleSelectedSubject ? (
              <tr>
                <th>No. Peserta</th>
                <th>Nama Santri</th>
                <th>Kelas</th>
                <th>Mata Pelajaran</th>
                <th>Nilai Asli</th>
                <th>Nilai Rapor (Min. 40)</th>
              </tr>
            ) : (
              <tr>
                <th>No. Peserta</th>
                <th>Nama Santri</th>
                <th>Kelas</th>
                {displayedSubjects.map((subj) => (
                  <th key={subj.id} style={{ whiteSpace: "nowrap" }}>
                    <div>{subj.nama_latin}</div>
                    <small style={{ fontWeight: 400, opacity: 0.75 }}>
                      {subj.kode}
                      {subj.tingkat ? ` · ${subj.tingkat}` : ""}
                    </small>
                  </th>
                ))}
                <th style={{ whiteSpace: "nowrap" }}>Rata-Rata</th>
                <th style={{ whiteSpace: "nowrap" }}>Kelengkapan</th>
              </tr>
            )}
          </thead>
          <tbody>
            {paginatedRows.map((row) => {
              if (singleSelectedSubject) {
                const rec = row.scores[singleSelectedSubject.id];
                const nilaiAsli =
                  rec?.nilai_akhir_asli ?? rec?.nilai_tulis ?? null;
                const nilaiRapor =
                  rec?.nilai_akhir_display ??
                  rec?.nilai_akhir_asli ??
                  rec?.nilai_tulis ??
                  null;

                return (
                  <tr key={row.id}>
                    <td>{row.no_peserta}</td>
                    <td>{row.nama_latin}</td>
                    <td>{row.kelas_nama}</td>
                    <td>
                      {singleSelectedSubject.kode} ·{" "}
                      {singleSelectedSubject.nama_latin}
                    </td>
                    <td>{nilaiAsli ?? "-"}</td>
                    <td>
                      {nilaiRapor !== null ? (
                        <strong>{nilaiRapor}</strong>
                      ) : (
                        <span style={{ opacity: 0.55 }}>-</span>
                      )}
                    </td>
                  </tr>
                );
              }

              return (
                <tr key={row.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{row.no_peserta}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{row.nama_latin}</td>
                  <td style={{ whiteSpace: "nowrap" }}>{row.kelas_nama}</td>
                  {displayedSubjects.map((subj) => {
                    const rec = row.scores[subj.id];
                    const nilaiRapor =
                      rec?.nilai_akhir_display ??
                      rec?.nilai_akhir_asli ??
                      rec?.nilai_tulis ??
                      null;

                    return (
                      <td key={subj.id} style={{ textAlign: "center" }}>
                        {nilaiRapor !== null ? (
                          <strong>{nilaiRapor}</strong>
                        ) : (
                          <span style={{ opacity: 0.45 }}>-</span>
                        )}
                      </td>
                    );
                  })}
                  <td style={{ textAlign: "center", whiteSpace: "nowrap" }}>
                    {row.average !== null ? (
                      <strong>{row.average}</strong>
                    ) : (
                      <span style={{ opacity: 0.45 }}>-</span>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {row.filledCount > 0 ? (
                      <span>
                        {row.filledCount}/{displayedSubjects.length} Mapel
                      </span>
                    ) : (
                      <span style={{ opacity: 0.6 }}>Belum ada</span>
                    )}
                  </td>
                </tr>
              );
            })}

            {!loading && paginatedRows.length === 0 && (
              <tr>
                <td colSpan={totalColumnCount}>
                  Tidak ada data santri aktif yang sesuai dengan filter.
                </td>
              </tr>
            )}

            {loading && (
              <tr>
                <td colSpan={totalColumnCount}>
                  Memuat data santri dan nilai mapel umum...
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="admin-pagination">
        <span>
          Halaman {safePage} dari {totalPages} · {studentRows.length} santri
        </span>
        <div>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={safePage <= 1 || loading}
          >
            Sebelumnya
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage >= totalPages || loading}
          >
            Berikutnya
          </button>
        </div>
      </div>

      {/* Modal Pratinjau & Impor Massal Nilai Akhir Mapel Umum (Dapodik) */}
      <ImportExcelModal<NilaiMapelImportRow>
        isOpen={importOpen}
        title="Impor Nilai Akhir Mapel Sekolah Umum (Dapodik SMP & SMK)"
        onClose={() => setImportOpen(false)}
        onDownloadTemplate={downloadTemplateNilaiMapel}
        onParseFile={async (file) => {
          const refs = await fetchNilaiMapelReferences();
          return parseNilaiMapelSpreadsheet(file, refs);
        }}
        onConfirmSave={async (validRows) => {
          await saveImportedNilaiMapel(validRows);
          setReloadKey((k) => k + 1);
          setNotice(
            `Berhasil mengimpor ${validRows.length} nilai akhir mapel sekolah umum.`
          );
        }}
        previewColumns={[
          { header: "No. Peserta", render: (r) => r.preview?.no_peserta ?? "-" },
          { header: "Nama Santri", render: (r) => r.preview?.nama_santri ?? "-" },
          { header: "Mapel Umum", render: (r) => r.preview?.nama_mapel ?? "-" },
          { header: "Semester", render: (r) => r.preview?.nama_semester ?? "-" },
          {
            header: "Nilai Akhir",
            render: (r) => r.preview?.nilai_akhir ?? r.nilai_tulis ?? "-",
          },
        ]}
      />
    </section>
  );
}