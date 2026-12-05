import { useRef, useState } from "react";
import { useMutate } from "../../hooks/useFetch";
import { useToast } from "../../hooks/useToast";

interface DataMutationToolsProps {
  projectId: string | undefined;
  tableId: string | undefined;
  docs: Record<string, unknown>[];
}

export function DataMutationTools({ projectId, tableId, docs }: DataMutationToolsProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<"upsert" | "purge">("upsert");
  const [payloadText, setPayloadText] = useState("[\n  {\n    \"name\": \"Example\"\n  }\n]");

  const queryKey = `docs-${projectId}-${tableId}`;
  const [runUpsert, upserting] = useMutate<unknown>("post", "/mutation/upsert", queryKey);
  const [runPurge, purging] = useMutate<unknown>("post", "/mutation/purge", queryKey);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(docs, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${tableId || "collection"}-export.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !tableId) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      runUpsert({ source: tableId, input: parsed });
    } catch {
      toast.error("Invalid JSON file");
    } finally {
      e.target.value = "";
    }
  };

  const handleExecuteMutation = () => {
    if (!tableId) return;
    try {
      const parsed = JSON.parse(payloadText);
      if (mode === "upsert") {
        runUpsert({ source: tableId, input: parsed });
      } else {
        runPurge({ source: tableId, input: Array.isArray(parsed) ? parsed : [parsed] });
      }
      setIsOpen(false);
    } catch {
      toast.error("Invalid JSON payload");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleExport}
        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        Export JSON
      </button>
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={upserting}
        className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        Import JSON
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleImportFile}
      />
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-brand-500 text-white hover:bg-brand-600"
      >
        Manual Mutation
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-semibold text-gray-800 dark:text-white">
                Manual Mutation ({tableId})
              </h4>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as "upsert" | "purge")}
                className="rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent px-2.5 py-1 text-xs text-gray-700 dark:text-gray-200"
              >
                <option value="upsert">Upsert (/mutation/upsert)</option>
                <option value="purge">Purge (/mutation/purge)</option>
              </select>
            </div>
            <textarea
              rows={8}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 p-3 font-mono text-xs text-gray-800 dark:text-gray-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={upserting || purging}
                onClick={handleExecuteMutation}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50"
              >
                {upserting || purging ? "Running..." : `Execute ${mode}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
