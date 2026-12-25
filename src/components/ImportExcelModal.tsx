import { useState, type ChangeEvent, type ReactNode } from "react";
import type { ParsePreviewResult } from "../utils/excelParser";

interface ColumnConfig<T> {
  header: string;
  render: (row: T) => ReactNode;
}

interface ImportExcelModalProps<T> {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  onDownloadTemplate: () => void;
  onParseFile: (file: File) => Promise<ParsePreviewResult<T>>;
  onConfirmSave: (validRows: T[]) => Promise<void>;
  previewColumns: ColumnConfig<T>[];
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null && "message" in err) {
    return String((err as { message: unknown }).message);
  }
  return fallback;
}

export function ImportExcelModal<T>({
  isOpen,
  title,
  onClose,
  onDownloadTemplate,
  onParseFile,
  onConfirmSave,
  previewColumns,
}: ImportExcelModalProps<T>) {
  const [previewResult, setPreviewResult] =
    useState<ParsePreviewResult<T> | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    if (isProcessing) return;
    setPreviewResult(null);
    setParseError(null);
    onClose();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setParseError(null);
    setPreviewResult(null);

    try {
      const result = await onParseFile(file);
      setPreviewResult(result);
    } catch (err) {
      console.error("Detail error baca file:", err);
      setParseError(
        extractErrorMessage(err, "Gagal membaca file spreadsheet.")
      );
    } finally {
      setIsProcessing(false);
      e.target.value = "";
    }
  };

  const handleSave = async () => {
    if (!previewResult || previewResult.validRows.length === 0) return;

    setIsProcessing(true);
    setParseError(null);
    try {
      await onConfirmSave(previewResult.validRows);
      setPreviewResult(null);
      onClose();
    } catch (err) {
      console.error("Detail error simpan data:", err);
      setParseError(
        extractErrorMessage(err, "Gagal menyimpan data ke database.")
      );
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(15, 23, 42, 0.55)",
        padding: "1rem",
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: "900px",
          maxHeight: "90vh",
          overflowY: "auto",
          backgroundColor: "#ffffff",
          padding: "1.5rem",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "1px solid #e2e8f0",
            paddingBottom: "0.75rem",
            marginBottom: "1rem",
          }}
        >
          <h4 style={{ margin: 0 }}>{title}</h4>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={handleClose}
            disabled={isProcessing}
          >
            Tutup
          </button>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
            padding: "0.75rem 1rem",
            backgroundColor: "#f8fafc",
            borderRadius: "8px",
            marginBottom: "1rem",
          }}
        >
          <div>
            <strong>1. Unduh Template Resmi (.xlsx)</strong>
            <p
              style={{
                margin: "0.25rem 0 0",
                fontSize: "0.85rem",
                opacity: 0.8,
              }}
            >
              Pastikan nama header kolom pada template tidak diubah.
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={onDownloadTemplate}
          >
            Unduh Template Excel
          </button>
        </div>

        <div style={{ marginBottom: "1rem" }}>
          <label style={{ display: "block", marginBottom: "0.4rem" }}>
            <strong>2. Unggah File Excel / CSV (.xlsx, .xls, .csv)</strong>
          </label>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            disabled={isProcessing}
          />
        </div>

        {parseError && (
          <p className="admin-feedback error" role="alert">
            {parseError}
          </p>
        )}

        {previewResult && (
          <div style={{ marginTop: "1rem" }}>
            <div
              style={{
                display: "flex",
                gap: "1rem",
                flexWrap: "wrap",
                marginBottom: "0.75rem",
                fontSize: "0.9rem",
              }}
            >
              <span>
                Total Baris: <strong>{previewResult.summary.totalRows}</strong>
              </span>
              <span style={{ color: "#15803d" }}>
                Valid: <strong>{previewResult.summary.validCount}</strong>
              </span>
              <span style={{ color: "#b91c1c" }}>
                Error: <strong>{previewResult.summary.invalidCount}</strong>
              </span>
            </div>

            {previewResult.errors.length > 0 && (
              <div
                className="admin-feedback error"
                style={{ maxHeight: "140px", overflowY: "auto" }}
              >
                <strong>Ditemukan kesalahan pada baris berikut:</strong>
                <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.25rem" }}>
                  {previewResult.errors.map((err, idx) => (
                    <li key={idx}>
                      Baris {err.rowNumber} ({err.identifier}): {err.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {previewResult.validRows.length > 0 && (
              <div
                className="admin-table-wrap"
                style={{
                  maxHeight: "280px",
                  overflowY: "auto",
                  marginTop: "0.75rem",
                }}
              >
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      {previewColumns.map((col, idx) => (
                        <th key={idx}>{col.header}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {previewResult.validRows.slice(0, 50).map((row, rIdx) => (
                      <tr key={rIdx}>
                        <td>{rIdx + 1}</td>
                        {previewColumns.map((col, cIdx) => (
                          <td key={cIdx}>{col.render(row)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {previewResult.validRows.length > 50 && (
                  <p
                    style={{
                      padding: "0.5rem",
                      fontSize: "0.85rem",
                      opacity: 0.75,
                    }}
                  >
                    Menampilkan pratinjau 50 dari{" "}
                    {previewResult.validRows.length} baris valid.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="admin-form-actions" style={{ marginTop: "1.25rem" }}>
          <button
            type="button"
            className="btn-primary"
            disabled={
              isProcessing ||
              !previewResult ||
              previewResult.validRows.length === 0 ||
              previewResult.invalidRows.length > 0
            }
            onClick={handleSave}
          >
            {isProcessing
              ? "Memproses..."
              : `Simpan ${previewResult?.summary.validCount ?? 0} Data`}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleClose}
            disabled={isProcessing}
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}