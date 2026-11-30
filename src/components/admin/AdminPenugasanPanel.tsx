import { useEffect, useMemo, useState, type FormEvent } from "react";
import { guruPenugasanService } from "../../services/guruPenugasanService";
import { masterDataService } from "../../services/masterDataService";
import type {
  GuruProfile,
  PenugasanGuruDetail,
} from "../../types/guru-penugasan";
import type { Kelas, MataPelajaran, Semester } from "../../types/master-data";
import { ImportExcelModal } from "../ImportExcelModal";
import {
  downloadTemplateGuru,
  parseGuruSpreadsheet,
  type GuruImportRow,
} from "../../utils/excelParser";
import {
  fetchGuruImportReferences,
  saveImportedGuru,
} from "../../services/excelImportService";

const PAGE_SIZE = 2;

type AssignmentDraft = {
  guru_id: string;
  mapel_id: string;
  kelas_id: string;
};

const emptyDraft: AssignmentDraft = { guru_id: "", mapel_id: "", kelas_id: "" };

export default function AdminPenugasanPanel() {
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [semesterId, setSemesterId] = useState("");
  const [classes, setClasses] = useState<Kelas[]>([]);
  const [subjects, setSubjects] = useState<MataPelajaran[]>([]);
  const [teachers, setTeachers] = useState<GuruProfile[]>([]);
  const [assignments, setAssignments] = useState<PenugasanGuruDetail[]>([]);
  const [classFilter, setClassFilter] = useState("");
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [draft, setDraft] = useState<AssignmentDraft>(emptyDraft);
  const [importOpen, setImportOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const activeSemester = useMemo(
    () => semesters.find((semester) => semester.is_active) ?? null,
    [semesters],
  );

  const selectedClass = useMemo(
    () => classes.find((kelas) => String(kelas.id) === classFilter) ?? null,
    [classes, classFilter],
  );

  useEffect(() => {
    let mounted = true;
    Promise.all([
      masterDataService.getSemesters(),
      masterDataService.getKelas(),
      masterDataService.getMataPelajaran(),
      guruPenugasanService.getAllGuruProfiles(),
    ])
      .then(([semesterData, classData, subjectData, teacherData]) => {
        if (!mounted) return;
        setSemesters(semesterData);
        setSemesterId((current) =>
          current && semesterData.some((s) => String(s.id) === current)
            ? current
            : String(
                semesterData.find((s) => s.is_active)?.id ??
                  semesterData[0]?.id ??
                  "",
              ),
        );
        setClasses(classData);
        setSubjects(subjectData);
        setTeachers(teacherData);
      })
      .catch((error: unknown) => {
        console.error("Gagal memuat data penugasan:", error);
        if (mounted) {
          setErrorMessage(
            "Data semester, kelas, mapel, atau guru tidak dapat dimuat.",
          );
        }
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!semesterId) {
      setAssignments([]);
      setCount(0);
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    setErrorMessage(null);
    guruPenugasanService
      .getPenugasanBySemesterPage(Number(semesterId), {
        page,
        limit: PAGE_SIZE,
        kelasId: classFilter ? Number(classFilter) : undefined,
      })
      .then((result) => {
        if (!mounted) return;
        setAssignments(result.data);
        setCount(result.count);
        const totalPages = Math.max(1, Math.ceil(result.count / PAGE_SIZE));
        if (page > totalPages) setPage(totalPages);
      })
      .catch((error: unknown) => {
        console.error("Gagal memuat daftar penugasan guru:", error);
        if (mounted) {
          setErrorMessage("Daftar penugasan guru tidak dapat dimuat.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [semesterId, classFilter, page, reloadKey]);

  const openImportModal = () => {
    setImportOpen(true);
    setErrorMessage(null);
    setNotice(null);
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!semesterId || !draft.guru_id || !draft.mapel_id || !draft.kelas_id) {
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      await guruPenugasanService.createPenugasan({
        guru_id: draft.guru_id,
        mapel_id: Number(draft.mapel_id),
        kelas_id: Number(draft.kelas_id),
        semester_id: Number(semesterId),
      });
      setDraft(emptyDraft);
      setNotice("Penugasan guru berhasil ditambahkan.");
      setReloadKey((key) => key + 1);
    } catch (error) {
      console.error("Gagal membuat penugasan guru:", error);
      setErrorMessage(
        "Penugasan gagal disimpan. Periksa duplikasi dan izin akses.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (assignmentId: number) => {
    if (!window.confirm("Hapus penugasan guru ini?")) return;
    setSaving(true);
    setErrorMessage(null);
    setNotice(null);
    try {
      await guruPenugasanService.deletePenugasan(assignmentId);
      setNotice("Penugasan berhasil dihapus.");
      setReloadKey((key) => key + 1);
    } catch (error) {
      console.error("Gagal menghapus penugasan guru:", error);
      setErrorMessage("Penugasan gagal dihapus.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="admin-panel">
      <div className="admin-panel-heading">
        <div>
          <h3>Penugasan Guru Pengampu</h3>
          <p>Hubungkan guru, mata pelajaran, kelas, dan semester.</p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={openImportModal}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            borderColor: "#0f766e",
            color: "#0f766e",
            backgroundColor: "#f0fdfa",
            fontWeight: 600,
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          Impor Excel Guru
        </button>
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
      {activeSemester && (
        <p className="admin-hint">
          Semester aktif: {activeSemester.semester} ·{" "}
          {activeSemester.tahun_ajaran}
        </p>
      )}

      <form className="card admin-form-grid" onSubmit={handleCreate}>
        <h4>Tambah Penugasan</h4>
        <label>
          <span>Semester *</span>
          <select
            required
            value={semesterId}
            onChange={(e) => {
              setSemesterId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Pilih semester</option>
            {semesters.map((semester) => (
              <option key={semester.id} value={semester.id}>
                {semester.tahun_ajaran} · {semester.semester ?? "-"}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Guru *</span>
          <select
            required
            value={draft.guru_id}
            onChange={(e) => setDraft({ ...draft, guru_id: e.target.value })}
          >
            <option value="">Pilih guru</option>
            {teachers.map((teacher) => (
              <option key={teacher.id} value={teacher.id}>
                {teacher.nama_lengkap}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Mata Pelajaran *</span>
          <select
            required
            value={draft.mapel_id}
            onChange={(e) => setDraft({ ...draft, mapel_id: e.target.value })}
          >
            <option value="">Pilih mapel</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.kode} · {subject.nama_latin}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Kelas *</span>
          <select
            required
            value={draft.kelas_id}
            onChange={(e) => setDraft({ ...draft, kelas_id: e.target.value })}
          >
            <option value="">Pilih kelas</option>
            {classes.map((kelas) => (
              <option key={kelas.id} value={kelas.id}>
                {kelas.nama_kelas}
              </option>
            ))}
          </select>
        </label>
        <div className="admin-form-actions">
          <button
            type="submit"
            className="btn-primary"
            disabled={saving || !semesterId}
          >
            {saving ? "Menyimpan..." : "Simpan Penugasan"}
          </button>
        </div>
      </form>

      <div className="admin-filters">
        <label>
          <span>Filter kelas</span>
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
      </div>

      {!loading && (
        <p className="admin-hint">
          {count} penugasan ditemukan
          {selectedClass ? ` untuk kelas ${selectedClass.nama_kelas}` : ""}.
        </p>
      )}

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Guru</th>
              <th>Mata Pelajaran</th>
              <th>Kategori</th>
              <th>Kelas</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {assignments.map((assignment) => (
              <tr key={assignment.id}>
                <td>{assignment.guru?.nama_lengkap ?? "-"}</td>
                <td>
                  {assignment.mata_pelajaran?.kode ?? "-"} ·{" "}
                  {assignment.mata_pelajaran?.nama_latin ?? "-"}
                </td>
                <td>{assignment.mata_pelajaran?.kategori ?? "-"}</td>
                <td>{assignment.kelas?.nama_kelas ?? "-"}</td>
                <td>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => handleDelete(assignment.id)}
                    disabled={saving || loading}
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
            {!loading && assignments.length === 0 && (
              <tr>
                <td colSpan={5}>
                  {selectedClass
                    ? `Belum ada penugasan untuk kelas ${selectedClass.nama_kelas} pada semester ini.`
                    : "Belum ada penugasan pada semester ini."}
                </td>
              </tr>
            )}
            {loading && (
              <tr>
                <td colSpan={5}>Memuat data...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="admin-pagination">
        <span>
          Halaman {page} dari {Math.max(1, Math.ceil(count / PAGE_SIZE))} ·{" "}
          {count} penugasan
        </span>
        <div>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1 || loading}
          >
            Sebelumnya
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setPage((current) => current + 1)}
            disabled={loading || page >= Math.ceil(count / PAGE_SIZE)}
          >
            Berikutnya
          </button>
        </div>
      </div>

      {/* Modal Pratinjau & Impor Massal Data Guru */}
      <ImportExcelModal<GuruImportRow>
        isOpen={importOpen}
        title="Impor Massal Data Guru Pengajar"
        onClose={() => setImportOpen(false)}
        onDownloadTemplate={downloadTemplateGuru}
        onParseFile={async (file) => {
          const refs = await fetchGuruImportReferences();
          teachers.forEach((t) => {
            if (t.nip) refs.existingNipSet.add(t.nip.trim());
          });
          return parseGuruSpreadsheet(file, refs.existingNipSet);
        }}
        onConfirmSave={async (validRows) => {
          await saveImportedGuru(validRows);
          setReloadKey((key) => key + 1);
          setNotice(`Berhasil mengimpor ${validRows.length} data guru.`);
        }}
        previewColumns={[
          { header: "NIP", render: (r) => r.nip ?? "-" },
          { header: "Nama Lengkap", render: (r) => r.nama_lengkap },
          { header: "Nama Arab", render: (r) => r.nama_arab ?? "-" },
          { header: "No. HP", render: (r) => r.no_hp ?? "-" },
        ]}
      />
    </section>
  );
}
