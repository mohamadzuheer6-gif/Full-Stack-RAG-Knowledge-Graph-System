"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Database,
  FileText,
  HardDrive,
  Layers,
  List,
  MessageSquarePlus,
  Network,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Waypoints,
  X,
} from "lucide-react";
import Modal from "@/components/ui/Modal";
import Spinner from "@/components/ui/Spinner";
import Markdown from "@/components/chat/Markdown";
import KnowledgeGraph from "@/components/knowledge/KnowledgeGraph";
import { useGraphStore } from "@/stores/graphStore";
import { useConfigStore } from "@/stores/configStore";
import { useChatStore } from "@/stores/chatStore";
import { useViewStore } from "@/stores/viewStore";
import {
  deleteKnowledgeFile,
  getEntities,
  getKnowledgeFile,
  getKnowledgeFiles,
  getKnowledgeStats,
  triggerExtraction,
} from "@/lib/api";
import { toast } from "@/stores/toastStore";
import type { EntityRecord, FileDetail, FileRecord, KnowledgeStats } from "@/types";

function StatCard({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: string | number;
  label: string;
}) {
  return (
    <div className="flex items-center gap-3.5 rounded-2xl border border-zinc-900 bg-zinc-900/40 px-5 py-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-800/80 text-zinc-400">
        {icon}
      </div>
      <div>
        <div className="text-lg font-semibold leading-tight text-zinc-100">{value}</div>
        <div className="text-[11px] font-medium text-zinc-500">{label}</div>
      </div>
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  completed: "bg-emerald-950/50 text-emerald-400 border-emerald-900/60",
  processing: "bg-amber-950/40 text-amber-400 border-amber-900/60",
  failed: "bg-red-950/40 text-red-400 border-red-900/60",
};

function EntityCell({
  file,
  extracting,
  onExtract,
}: {
  file: FileRecord;
  extracting: boolean;
  onExtract: () => void;
}) {
  const status = file.entity_status ?? "skipped";
  if (status === "completed") {
    return (
      <span
        className="text-xs text-zinc-400"
        title={`${file.entity_count ?? 0} entities, ${file.relation_count ?? 0} relations`}
      >
        ⬡ {file.entity_count ?? 0} · {file.relation_count ?? 0} rel
      </span>
    );
  }
  if (status === "processing" || extracting) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-400">
        <Spinner size={11} /> extracting…
      </span>
    );
  }
  if (status === "queued") {
    return <span className="text-[11px] text-amber-400/70">queued…</span>;
  }
  if (status === "failed") {
    return (
      <span className="inline-flex items-center gap-2">
        <span className="text-[11px] text-red-400" title={file.entity_error ?? "Extraction failed"}>
          failed
        </span>
        {file.status === "completed" && (
          <button
            onClick={onExtract}
            className="rounded-md border border-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
          >
            Retry
          </button>
        )}
      </span>
    );
  }
  // skipped — offer manual extraction for ingested files
  if (file.status !== "completed") return <span className="text-xs text-zinc-700">—</span>;
  return (
    <button
      onClick={onExtract}
      title="Extract entities & relations with the current chat model"
      className="inline-flex items-center gap-1 rounded-md border border-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 transition-colors hover:border-teal-900/60 hover:text-teal-300"
    >
      <Sparkles size={10} /> Extract
    </button>
  );
}

const ENTITY_BADGES: Record<string, string> = {
  person: "bg-sky-950/60 text-sky-300 border-sky-900/60",
  organization: "bg-amber-950/60 text-amber-300 border-amber-900/60",
  place: "bg-emerald-950/60 text-emerald-300 border-emerald-900/60",
  concept: "bg-violet-950/60 text-violet-300 border-violet-900/60",
  event: "bg-rose-950/60 text-rose-300 border-rose-900/60",
  other: "bg-zinc-800/80 text-zinc-300 border-zinc-700",
};

export default function KnowledgeView() {
  const [stats, setStats] = useState<KnowledgeStats | null>(null);
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [fileSearch, setFileSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [detailFile, setDetailFile] = useState<FileDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Entities explorer state
  const [entities, setEntities] = useState<EntityRecord[]>([]);
  const [entitiesLoading, setEntitiesLoading] = useState(false);
  const [entityQuery, setEntityQuery] = useState("");
  const [entityType, setEntityType] = useState("");
  const [entityFileId, setEntityFileId] = useState<number | undefined>(undefined);

  const tab = useGraphStore((s) => s.tab);
  const setTab = useGraphStore((s) => s.setTab);
  const focusNode = useGraphStore((s) => s.focusNode);
  const [confirmDelete, setConfirmDelete] = useState<FileRecord | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [extractingIds, setExtractingIds] = useState<Set<number>>(new Set());
  const configPayload = useConfigStore((s) => s.payload);
  const setPendingPrompt = useChatStore((s) => s.setPendingPrompt);
  const setActiveView = useViewStore((s) => s.setActiveView);

  const refresh = useCallback(async () => {
    try {
      const [s, f] = await Promise.all([
        getKnowledgeStats(),
        getKnowledgeFiles() as Promise<FileRecord[]>,
      ]);
      setStats(s);
      setFiles(f ?? []);
    } catch (err) {
      toast("error", `Failed to load knowledge base: ${err instanceof Error ? err.message : err}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshEntities = useCallback(async () => {
    setEntitiesLoading(true);
    try {
      const list = await getEntities({
        q: entityQuery.trim() || undefined,
        type: entityType || undefined,
        fileId: entityFileId,
        limit: 200,
      });
      setEntities(list ?? []);
    } catch (err) {
      toast("error", `Failed to load entities: ${err instanceof Error ? err.message : err}`);
    } finally {
      setEntitiesLoading(false);
    }
  }, [entityQuery, entityType, entityFileId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (tab === "entities") {
      refreshEntities();
    }
  }, [tab, refreshEntities]);

  // Auto-poll while any file or background entity extraction is active
  const hasActiveJobs = useMemo(
    () =>
      files.some(
        (f) =>
          f.status === "processing" ||
          f.entity_status === "queued" ||
          f.entity_status === "processing"
      ),
    [files]
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const t = setInterval(() => {
      refresh();
      if (tab === "entities") refreshEntities();
    }, 3000);
    return () => clearInterval(t);
  }, [hasActiveJobs, refresh, refreshEntities, tab]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return files.filter((f) => {
      if (statusFilter !== "all" && f.status !== statusFilter) return false;
      if (!q) return true;
      return (
        f.filename.toLowerCase().includes(q) ||
        (f.embedding_model ?? "").toLowerCase().includes(q)
      );
    });
  }, [files, fileSearch, statusFilter]);

  const openDetail = async (f: FileRecord) => {
    setDetailLoading(true);
    setDetailFile({ ...f, raw_markdown: null });
    try {
      const full = await getKnowledgeFile(f.id);
      setDetailFile(full);
    } catch (err) {
      toast("error", `Failed to load file details: ${err instanceof Error ? err.message : err}`);
      setDetailFile(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const onExtract = async (f: FileRecord) => {
    setExtractingIds((s) => new Set(s).add(f.id));
    try {
      const res = await triggerExtraction(f.id, configPayload());
      if (res.status === "already_running") {
        toast("info", `Extraction already running for "${f.filename}".`);
      } else {
        toast("success", `Entity extraction started for "${f.filename}".`);
      }
      await refresh();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Extraction failed to start.");
    } finally {
      setExtractingIds((s) => {
        const next = new Set(s);
        next.delete(f.id);
        return next;
      });
    }
  };

  const onDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const res = await deleteKnowledgeFile(confirmDelete.id);
      toast("success", `Deleted "${confirmDelete.filename}" — ${res.chunks_removed} chunks removed.`);
      setConfirmDelete(null);
      await refresh();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-zinc-100">Knowledge Base</h1>
          <p className="mt-1 text-sm text-zinc-500">Everything indexed and searchable right now.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-zinc-800 bg-zinc-900/50 p-1" role="tablist" aria-label="Knowledge view">
            <button
              role="tab"
              aria-selected={tab === "list"}
              onClick={() => setTab("list")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${tab === "list" ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              <List size={13} /> List
            </button>
            <button
              role="tab"
              aria-selected={tab === "entities"}
              onClick={() => setTab("entities")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${tab === "entities" ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              <Network size={13} /> Entities
            </button>
            <button
              role="tab"
              aria-selected={tab === "graph"}
              onClick={() => setTab("graph")}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 ${tab === "graph" ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"}`}
            >
              <Waypoints size={13} /> Graph
            </button>
          </div>
          <button
            onClick={() => {
              setLoading(true);
              refresh();
              if (tab === "entities") refreshEntities();
            }}
            aria-label="Refresh"
            className="rounded-lg border border-zinc-800 p-2 text-zinc-500 transition-colors hover:border-zinc-600 hover:text-zinc-200"
          >
            <RefreshCw size={14} className={loading || entitiesLoading ? "animate-spin" : ""} />
          </button>
        </div>
      </header>

      {/* Keep the graph mounted when hidden: preserves sim state + avoids refetch. */}
      <div className={tab === "graph" ? "mb-8" : "hidden"}>
        <KnowledgeGraph />
      </div>

      {/* Entities explorer */}
      {tab === "entities" && (
        <section className="mb-8 overflow-hidden rounded-2xl border border-zinc-900 bg-zinc-900/30">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-900 px-4 py-3.5 sm:px-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Extracted Entities ({entities.length})
            </h2>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative flex-1 sm:w-48 sm:flex-none">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-600" />
                <input
                  value={entityQuery}
                  onChange={(e) => setEntityQuery(e.target.value)}
                  placeholder="Search entities…"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 py-1.5 pl-8 pr-7 text-[16px] text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-zinc-600 sm:text-xs"
                />
                {entityQuery && (
                  <button
                    onClick={() => setEntityQuery("")}
                    aria-label="Clear entity search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-600 hover:text-zinc-300"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <select
                value={entityType}
                onChange={(e) => setEntityType(e.target.value)}
                aria-label="Filter entity type"
                className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2.5 py-1.5 text-xs text-zinc-300 outline-none focus:border-zinc-600"
              >
                <option value="">All types</option>
                <option value="person">Person</option>
                <option value="organization">Organization</option>
                <option value="place">Place</option>
                <option value="concept">Concept</option>
                <option value="event">Event</option>
                <option value="other">Other</option>
              </select>
              <select
                value={entityFileId ?? ""}
                onChange={(e) => setEntityFileId(e.target.value ? Number(e.target.value) : undefined)}
                aria-label="Filter entity by file"
                className="max-w-[160px] truncate rounded-lg border border-zinc-800 bg-zinc-950/60 px-2.5 py-1.5 text-xs text-zinc-300 outline-none focus:border-zinc-600"
              >
                <option value="">All files</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.filename}
                  </option>
                ))}
              </select>
            </div>
          </header>

          {entitiesLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-600">
              <Spinner /> Loading entities…
            </div>
          ) : entities.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
              <Network size={22} className="text-zinc-700" />
              <p className="text-xs text-zinc-500">
                No extracted entities match this filter. Enable “Extract knowledge graph” on upload or click Extract on a file.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-900/80">
              {entities.map((ent) => (
                <div
                  key={ent.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-zinc-900/50 sm:px-5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${ENTITY_BADGES[ent.type] ?? ENTITY_BADGES.other
                        }`}
                    >
                      {ent.type}
                    </span>
                    <span className="truncate text-[13px] font-medium text-zinc-200" title={ent.name}>
                      {ent.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] tabular-nums text-zinc-500">
                      {ent.mention_count} mention{ent.mention_count === 1 ? "" : "s"} · {ent.file_count} file
                      {ent.file_count === 1 ? "" : "s"}
                    </span>
                    <button
                      onClick={() => {
                        focusNode(`e${ent.id}`);
                      }}
                      title="View entity in knowledge graph"
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 px-2 py-1 text-[11px] text-zinc-400 transition-colors hover:border-violet-900/60 hover:text-violet-300"
                    >
                      <Waypoints size={11} /> Graph
                    </button>
                    <button
                      onClick={() => {
                        setPendingPrompt(`What do my documents say about "${ent.name}" (${ent.type})?`);
                        setActiveView("chat");
                      }}
                      title="Ask chat about this entity"
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 px-2 py-1 text-[11px] text-zinc-400 transition-colors hover:border-teal-900/60 hover:text-teal-300"
                    >
                      <MessageSquarePlus size={11} /> Ask
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className={tab === "list" ? undefined : "hidden"}>
        {/* Stat cards */}
        <section className="mb-8 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatCard icon={<FileText size={17} />} value={stats?.total_files ?? "—"} label="Files indexed" />
          <StatCard icon={<Layers size={17} />} value={stats?.total_chunks ?? "—"} label="Chunks embedded" />
          <StatCard
            icon={<HardDrive size={17} />}
            value={stats ? `${stats.total_storage_mb.toFixed(1)} MB` : "—"}
            label="Storage used"
          />
        </section>

        {/* Files table */}
        <section className="mb-8 overflow-hidden rounded-2xl border border-zinc-900 bg-zinc-900/30">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-900 px-4 py-3.5 sm:px-5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Indexed files ({filteredFiles.length})
            </h2>
            {files.length > 0 && (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <div className="relative flex-1 sm:w-44 sm:flex-none">
                  <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-600" />
                  <input
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder="Filter files…"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950/60 py-1.5 pl-8 pr-7 text-[16px] text-zinc-200 outline-none placeholder:text-zinc-600 focus:border-zinc-600 sm:text-xs"
                  />
                  {fileSearch && (
                    <button
                      onClick={() => setFileSearch("")}
                      aria-label="Clear file filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-600 hover:text-zinc-300"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by status"
                  className="rounded-lg border border-zinc-800 bg-zinc-950/60 px-2.5 py-1.5 text-xs text-zinc-300 outline-none focus:border-zinc-600"
                >
                  <option value="all">All statuses</option>
                  <option value="completed">Completed</option>
                  <option value="processing">Processing</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            )}
          </header>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-600">
              <Spinner /> Loading…
            </div>
          ) : filteredFiles.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-14">
              <Database size={22} className="text-zinc-700" />
              <p className="text-xs text-zinc-600">
                {files.length === 0 ? "No documents yet — upload one to get started." : "No matching documents."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead>
                  <tr className="text-[10.5px] uppercase tracking-wider text-zinc-600">
                    <th className="px-4 py-2.5 font-medium sm:px-5">File</th>
                    <th className="px-3 py-2.5 font-medium sm:px-4">Status</th>
                    <th className="px-3 py-2.5 font-medium sm:px-4">Chunks</th>
                    <th className="hidden px-4 py-2.5 font-medium md:table-cell">Entities</th>
                    <th className="hidden px-4 py-2.5 font-medium md:table-cell">Model</th>
                    <th className="hidden px-4 py-2.5 font-medium lg:table-cell">Added</th>
                    <th className="px-3 py-2.5 sm:px-4" />
                  </tr>
                </thead>
                <tbody>
                  {filteredFiles.map((f) => (
                    <tr
                      key={f.id}
                      className="border-t border-zinc-900/80 transition-colors hover:bg-zinc-900/50"
                    >
                      <td className="max-w-[140px] truncate px-4 py-3 font-medium text-zinc-200 sm:max-w-[220px] sm:px-5" title={f.filename}>
                        <button
                          onClick={() => openDetail(f)}
                          className="max-w-full truncate text-left hover:text-white hover:underline hover:decoration-zinc-600 hover:underline-offset-2"
                        >
                          {f.filename}
                        </button>
                      </td>
                      <td className="px-3 py-3 sm:px-4">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[f.status] ?? ""
                            }`}
                        >
                          {f.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 tabular-nums text-zinc-400 sm:px-4">{f.total_chunks}</td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <EntityCell file={f} extracting={extractingIds.has(f.id)} onExtract={() => onExtract(f)} />
                      </td>
                      <td className="hidden max-w-[150px] truncate px-4 py-3 text-xs text-zinc-500 md:table-cell" title={f.embedding_model ?? ""}>
                        {f.embedding_model ?? "—"}
                      </td>
                      <td className="hidden px-4 py-3 text-xs text-zinc-500 lg:table-cell">
                        {new Date(f.created_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                        })}
                      </td>
                      <td className="px-3 py-3 text-right sm:px-4">
                        <button
                          onClick={() => setConfirmDelete(f)}
                          aria-label={`Delete ${f.filename}`}
                          className="rounded-lg p-1.5 text-zinc-600 transition-colors hover:bg-red-950/40 hover:text-red-400"
                        >
                          <Trash2 size={13.5} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Models in use */}
        {stats && stats.models_used.length > 0 && (
          <section className="overflow-hidden rounded-2xl border border-zinc-900 bg-zinc-900/30">
            <header className="border-b border-zinc-900 px-5 py-3.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Embedding models in use
              </h2>
            </header>
            <div className="divide-y divide-zinc-900/80">
              {stats.models_used.map((m) => (
                <div key={m.model} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="truncate font-mono text-xs text-zinc-300" title={m.model}>
                    {m.model}
                  </span>
                  <span className="shrink-0 text-xs text-zinc-500">
                    {m.chunk_count.toLocaleString()} chunks · {m.file_count} file
                    {m.file_count === 1 ? "" : "s"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* File details modal */}
        <Modal
          open={!!detailFile}
          onClose={() => setDetailFile(null)}
          title={detailFile?.filename ?? "File details"}
          wide
        >
          {detailFile && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_STYLES[detailFile.status] ?? ""
                    }`}
                >
                  {detailFile.status}
                </span>
                <span className="rounded-md bg-zinc-800 px-2 py-0.5">{detailFile.total_chunks} chunks</span>
                {detailFile.embedding_model && (
                  <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono">{detailFile.embedding_model}</span>
                )}
                {typeof detailFile.file_size_bytes === "number" && (
                  <span className="rounded-md bg-zinc-800 px-2 py-0.5">
                    {(detailFile.file_size_bytes / 1024).toFixed(1)} KB
                  </span>
                )}
                <div className="ml-auto flex items-center gap-2">
                  <EntityCell
                    file={detailFile}
                    extracting={extractingIds.has(detailFile.id)}
                    onExtract={() => onExtract(detailFile)}
                  />
                </div>
              </div>

              {detailFile.error_message && (
                <div className="rounded-xl border border-red-950/60 bg-red-950/20 p-3 text-xs text-red-300">
                  Ingestion error: {detailFile.error_message}
                </div>
              )}
              {detailFile.entity_error && (
                <div className="rounded-xl border border-amber-950/60 bg-amber-950/20 p-3 text-xs text-amber-300">
                  Entity extraction error: {detailFile.entity_error}
                </div>
              )}

              <div className="max-h-[52dvh] overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4">
                {detailLoading ? (
                  <div className="flex items-center justify-center gap-2 py-8 text-xs text-zinc-500">
                    <Spinner /> Loading parsed markdown…
                  </div>
                ) : (
                  <Markdown content={detailFile.raw_markdown || "*No parsed markdown stored for this file.*"} />
                )}
              </div>
            </div>
          )}
        </Modal>

        {/* Delete confirmation */}
        <Modal open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title="Delete file?">
          <p className="text-sm leading-relaxed text-zinc-400">
            This permanently removes{" "}
            <span className="font-semibold text-zinc-200">{confirmDelete?.filename}</span> and all of
            its chunks. Chat history is kept.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              onClick={() => setConfirmDelete(null)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              onClick={onDelete}
              disabled={deleting}
              className="flex items-center gap-1.5 rounded-lg bg-red-950/70 px-3.5 py-2 text-xs font-semibold text-red-300 transition-colors hover:bg-red-900/70 disabled:opacity-50"
            >
              {deleting && <Spinner size={12} />} Delete
            </button>
          </div>
        </Modal>
      </div>
    </main>
  );
}
