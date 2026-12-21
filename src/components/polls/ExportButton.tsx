"use client";

/** Client-side CSV download of the creator's export rows (no server round-trip). */
export function ExportButton({
  columns,
  rows,
  filename,
}: {
  columns: string[];
  rows: Record<string, string>[];
  filename: string;
}) {
  function toCsv(): string {
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = columns.map(esc).join(",");
    const body = rows.map((r) => columns.map((c) => esc(r[c] ?? "")).join(",")).join("\n");
    return `${head}\n${body}`;
  }

  function download() {
    const blob = new Blob([toCsv()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <button onClick={download} disabled={!rows.length} className="btn btn-ghost text-sm">
      ⬇ Export CSV ({rows.length})
    </button>
  );
}
