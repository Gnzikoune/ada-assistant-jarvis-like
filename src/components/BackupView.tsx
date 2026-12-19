import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Download,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AdaWorkspaceData } from '../types/ada';
import { getPhotoStats } from '../lib/photoDb';
import {
  estimateLocalStorageBytes,
  formatBytes,
  validateImportedWorkspace,
} from '../lib/storage';
import { triggerFileDownload } from '../lib/matching';

interface BackupViewProps {
  workspace: AdaWorkspaceData;
  onImportWorkspace: (data: AdaWorkspaceData) => void;
  onResetWorkspace: () => Promise<void>;
}

export function BackupView({
  workspace,
  onImportWorkspace,
  onResetWorkspace,
}: BackupViewProps) {
  const [photoStats, setPhotoStats] = useState({ count: 0, estimatedBytes: 0 });
  const [structuredBytes, setStructuredBytes] = useState(0);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<AdaWorkspaceData | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStructuredBytes(estimateLocalStorageBytes());
    void getPhotoStats().then(setPhotoStats);
  }, [workspace]);

  const totalVersions = workspace.projects.reduce(
    (sum, p) => sum + (p.versions?.length ?? 0),
    0,
  );

  const handleExportAll = () => {
    const payload: AdaWorkspaceData = {
      ...workspace,
      exportedAt: new Date().toISOString(),
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      JSON.stringify(payload, null, 2),
      `ada-sauvegarde-${dateStamp}.json`,
      'application/json;charset=utf-8',
    );
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validated = validateImportedWorkspace(parsed);
      setPendingImport(validated);
    } catch (err) {
      setPendingImport(null);
      setImportError(
        err instanceof Error
          ? err.message
          : 'Impossible de lire ce fichier de sauvegarde JSON.',
      );
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    onImportWorkspace(pendingImport);
    setImportSuccess(
      `Sauvegarde importée : ${pendingImport.projects.length} projets et ${pendingImport.inventory.length} pièces d’inventaire.`,
    );
    setPendingImport(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
          Sauvegarde locale
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Toutes vos données restent stockées dans ce navigateur. Exportez régulièrement un fichier JSON pour conserver une copie sur votre PC.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Projets</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {workspace.projects.length}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums">
            {totalVersions} versions enregistrées
          </p>
        </div>
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Inventaire</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {workspace.inventory.length}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">références suivies</p>
        </div>
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Photos locales</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {photoStats.count}
          </p>
          <p className="mt-0.5 font-mono text-xs text-[#64748B] tabular-nums">
            {formatBytes(photoStats.estimatedBytes)}
          </p>
        </div>
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Données structurées</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {formatBytes(structuredBytes)}
          </p>
          <p className="mt-0.5 text-xs text-[#64748B]">localStorage</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <section className="flex flex-col justify-between rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 p-6">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Exporter tout l’espace de travail
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
              Télécharge un fichier JSON lisible contenant tous vos projets, leur historique de versions, votre inventaire, les emplacements et l’état des listes d’achats.
            </p>
          </div>
          <div className="mt-5">
            <button
              type="button"
              onClick={handleExportAll}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Exporter en JSON
            </button>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 p-6">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Importer une sauvegarde JSON
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
              Restaurez une sauvegarde précédemment exportée depuis Ada. Un aperçu vous sera demandé avant de remplacer les données actuelles.
            </p>
            {importError ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#F87171]/35 bg-[#450A0A]/50 px-3 py-2 text-xs text-[#FECACA]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F87171]" aria-hidden="true" />
                <span>{importError}</span>
              </div>
            ) : null}
            {importSuccess ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#34D399]/35 bg-[#064E3B]/40 px-3 py-2 text-xs text-[#6EE7B7]">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{importSuccess}</span>
              </div>
            ) : null}
          </div>

          <div className="mt-5">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
              className="sr-only"
            />
            {pendingImport ? (
              <div className="space-y-3 rounded-lg border border-[#38BDF8]/35 bg-[#0C2036] p-3 text-xs text-[#E0F2FE]">
                <p>
                  Remplacer les données actuelles par{' '}
                  <strong>{pendingImport.projects.length} projets</strong> et{' '}
                  <strong>{pendingImport.inventory.length} pièces</strong> ?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="rounded-md bg-[#38BDF8] px-3 py-1.5 font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
                  >
                    Confirmer l’import
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="rounded-md border border-[#334155] bg-[#0F172A] px-3 py-1.5 font-medium text-[#CBD5E1]"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:border-[#38BDF8]/40 hover:text-white"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Choisir un fichier JSON
              </button>
            )}
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 p-6">
        <h2 className="text-base font-semibold text-[#F8FAFC]">
          Réinitialiser l’espace local
        </h2>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Supprime définitivement tous les projets, l’inventaire et les photos stockées dans ce navigateur. Pensez à exporter en JSON au préalable.
        </p>

        {confirmReset ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-[#F87171]/35 bg-[#450A0A]/50 px-4 py-3 text-sm text-[#FECACA]">
            <span>Confirmez-vous la suppression de toutes vos données locales ?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onResetWorkspace();
                  setConfirmReset(false);
                }}
                className="rounded-md bg-[#DC2626] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#B91C1C]"
              >
                Tout supprimer
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-md border border-[#334155] bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#CBD5E1]"
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="mt-4 inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#F87171]/35 bg-[#450A0A]/30 px-4 py-1.5 text-sm font-medium text-[#FCA5A5] hover:bg-[#450A0A]/60"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Vider les données locales
          </button>
        )}
      </section>
    </div>
  );
}
