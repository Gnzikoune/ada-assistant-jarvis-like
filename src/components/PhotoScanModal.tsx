import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { InventoryItem, ScannedPartCandidate } from '../types/ada';
import { apiScanInventory, ClientApiError } from '../lib/api';
import { compressImageToDataUrl, savePhoto } from '../lib/photoDb';
import { createId } from '../lib/storage';
import { HolographicSphere } from './HolographicSphere';

interface PhotoScanModalProps {
  categories: string[];
  preferredCameraId?: string;
  onClose: () => void;
  onCommitItems: (items: InventoryItem[], customCategory?: string) => void;
}

type ModalStep = 'capture' | 'scanning' | 'validate';

function confidenceLabel(confidence: number): string {
  if (confidence >= 80) return `${confidence}% · Élevée`;
  if (confidence >= 55) return `${confidence}% · Moyenne`;
  return `${confidence}% · À vérifier`;
}

export function PhotoScanModal({
  categories,
  preferredCameraId,
  onClose,
  onCommitItems,
}: PhotoScanModalProps) {
  const [step, setStep] = useState<ModalStep>('capture');
  const [sourceMode, setSourceMode] = useState<'upload' | 'camera'>('upload');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [imageLabel, setImageLabel] = useState<string>('');
  const [userHint, setUserHint] = useState<string>('');
  const [defaultLocation, setDefaultLocation] = useState<string>('');
  const [sceneNote, setSceneNote] = useState<string>('');
  const [candidates, setCandidates] = useState<ScannedPartCandidate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      abortRef.current?.abort();
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    setSourceMode('camera');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'La webcam n’est pas disponible dans ce navigateur. Utilisez l’import d’une photo.',
      );
      return;
    }
    try {
      let stream: MediaStream | null = null;
      if (preferredCameraId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: { exact: preferredCameraId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          // Repli sur la caméra par défaut si la caméra mémorisée est débranchée
        }
      }
      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      }
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError(
        'Impossible d’accéder à la webcam (permission refusée ou caméra absente). Vous pouvez importer une image.',
      );
      setCameraActive(false);
    }
  };

  const handleCaptureSnapshot = async () => {
    const video = videoRef.current;
    if (!video || !cameraActive) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();
    try {
      const compressed = await compressImageToDataUrl(canvas, 1280, 0.82);
      setImageDataUrl(compressed.dataUrl);
      setImageMime(compressed.mimeType);
      setImageLabel(
        `Photo webcam · ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
      );
      setError(null);
    } catch {
      setError('Impossible de capturer l’image depuis la webcam.');
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Sélectionnez un fichier image valide (JPG, PNG ou WebP).');
      return;
    }
    stopCamera();
    setError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 1280, 0.82);
      setImageDataUrl(compressed.dataUrl);
      setImageMime(compressed.mimeType);
      setImageLabel(file.name);
    } catch {
      setError('Impossible de préparer cette image. Essayez un autre fichier JPG/PNG.');
    }
  };

  const handleRunScan = async () => {
    if (!imageDataUrl) {
      setError('Prenez ou importez d’abord une photo.');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setStep('scanning');
    setError(null);
    try {
      const result = await apiScanInventory(
        imageDataUrl,
        imageMime,
        userHint,
        controller.signal,
      );
      setSceneNote(result.sceneNote || '');
      const mapped: ScannedPartCandidate[] = (result.items ?? []).map((item) => ({
        id: createId('cand'),
        name: item.name,
        category: categories.includes(item.category) ? item.category : 'Autre',
        quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
        confidence: Math.max(0, Math.min(100, Math.round(Number(item.confidence) || 0))),
        location: defaultLocation.trim(),
        note: item.note || '',
        selected: true,
      }));
      setCandidates(mapped);
      setStep('validate');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStep('capture');
        return;
      }
      setError(
        err instanceof ClientApiError
          ? err.message
          : 'Erreur lors de l’analyse photo. Votre image est conservée pour réessayer.',
      );
      setStep('capture');
    }
  };

  const handleAddManualCandidate = () => {
    setCandidates((prev) => [
      ...prev,
      {
        id: createId('cand'),
        name: '',
        category: categories[0] ?? 'Électronique',
        quantity: 1,
        confidence: 100,
        location: defaultLocation.trim(),
        note: 'Ajouté manuellement lors de la validation',
        selected: true,
      },
    ]);
  };

  const handleCommit = async () => {
    const selected = candidates.filter((c) => c.selected && c.name.trim() !== '');
    if (selected.length === 0) {
      setError('Sélectionnez au moins une pièce nommée avant d’enregistrer.');
      return;
    }

    let photoId: string | undefined;
    if (imageDataUrl) {
      photoId = createId('photo');
      await savePhoto(photoId, imageDataUrl);
    }

    const now = new Date().toISOString();
    const newItems: InventoryItem[] = selected.map((cand) => ({
      id: createId('inv'),
      name: cand.name.trim(),
      category: cand.category || 'Autre',
      quantity: Math.max(1, Math.round(cand.quantity) || 1),
      location: cand.location.trim() || undefined,
      notes: cand.note.trim() || undefined,
      confidence: cand.confidence,
      photoId,
      photoLabel: imageLabel || 'Photo analysée',
      addedAt: now,
      updatedAt: now,
    }));

    onCommitItems(newItems);
    onClose();
  };

  const selectedCount = candidates.filter(
    (c) => c.selected && c.name.trim() !== '',
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/80 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-modal-title"
    >
      <div className="flex max-h-[calc(100dvh-1rem)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220] shadow-2xl sm:max-h-[92vh]">
        <div className="flex items-center justify-between border-b border-[#1E293B] px-4 py-3 sm:px-6 sm:py-4">
          <div>
            <h2 id="scan-modal-title" className="text-lg font-semibold text-[#F8FAFC]">
              {step === 'validate'
                ? 'Validation manuelle obligatoire'
                : 'Analyse visuelle d’atelier'}
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              {step === 'validate'
                ? 'Vérifiez, corrigez ou décochez chaque pièce. Rien n’est enregistré sans votre accord.'
                : 'Importez une photo ou utilisez votre webcam pour identifier les pièces présentes.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              stopCamera();
              onClose();
            }}
            aria-label="Fermer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#1E293B] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {error ? (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-[#F87171]/35 bg-[#450A0A]/50 px-4 py-3 text-sm text-[#FECACA]">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" aria-hidden="true" />
                <span>{error}</span>
              </div>
              {imageDataUrl && step === 'capture' ? (
                <button
                  type="button"
                  onClick={() => void handleRunScan()}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#F87171]/40 bg-[#7F1D1D]/40 px-2.5 py-1 text-xs font-medium text-[#FEE2E2]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Réessayer
                </button>
              ) : null}
            </div>
          ) : null}

          {step === 'capture' ? (
            <div className="space-y-5">
              <div className="flex items-center gap-1 rounded-lg border border-[#1E293B] bg-[#060B14] p-1 w-fit">
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setSourceMode('upload');
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    sourceMode === 'upload'
                      ? 'bg-[#1E293B] text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Importer une photo
                </button>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    sourceMode === 'camera'
                      ? 'bg-[#1E293B] text-[#F8FAFC]'
                      : 'text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Utiliser la webcam
                </button>
              </div>

              {imageDataUrl ? (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_280px]">
                  <div className="relative overflow-hidden rounded-xl border border-[#1E293B] bg-[#060B14]">
                    <img
                      src={imageDataUrl}
                      alt="Aperçu des pièces à analyser"
                      referrerPolicy="no-referrer"
                      className="max-h-[340px] w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setImageDataUrl(null);
                        setImageLabel('');
                      }}
                      className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg border border-[#334155] bg-[#0B1220]/90 px-2.5 py-1.5 text-xs font-medium text-[#E2E8F0] hover:bg-[#1E293B]"
                    >
                      Changer de photo
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label htmlFor="scan-hint" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                        Indication optionnelle pour Astra
                      </label>
                      <textarea
                        id="scan-hint"
                        rows={3}
                        value={userHint}
                        onChange={(e) => setUserHint(e.target.value)}
                        placeholder="Ex. : résistances 1/4 W, vis M3, câbles Dupont"
                        className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="scan-location" className="mb-1 block text-xs font-medium text-[#CBD5E1]">
                        Emplacement par défaut (optionnel)
                      </label>
                      <input
                        id="scan-location"
                        type="text"
                        value={defaultLocation}
                        onChange={(e) => setDefaultLocation(e.target.value)}
                        placeholder="Ex. : Boîte A2, Tiroir 3"
                        className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                      />
                    </div>
                    <p className="text-xs leading-relaxed text-[#64748B]">
                      La photo est compressée puis conservée uniquement en local dans votre navigateur.
                    </p>
                  </div>
                </div>
              ) : sourceMode === 'camera' ? (
                <div className="space-y-3">
                  {cameraError ? (
                    <div className="rounded-lg border border-[#FBBF24]/35 bg-[#451A03]/50 px-4 py-3 text-sm text-[#FDE68A]">
                      {cameraError}
                    </div>
                  ) : null}
                  <div className="relative overflow-hidden rounded-xl border border-[#1E293B] bg-[#020617] aspect-video max-h-[360px] w-full flex items-center justify-center">
                    {cameraActive ? (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="text-center text-sm text-[#94A3B8] px-4">
                        Webcam inactive. Activez-la ou importez un fichier image.
                      </div>
                    )}
                  </div>
                  {cameraActive ? (
                    <div className="flex justify-center">
                      <button
                        type="button"
                        onClick={() => void handleCaptureSnapshot()}
                        className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#38BDF8] px-5 py-2 text-sm font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
                      >
                        <Camera className="h-4 w-4" aria-hidden="true" />
                        Capturer cette photo
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    void handleFileSelected(file);
                  }}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-16 text-center transition-colors ${
                    dragging
                      ? 'border-[#38BDF8] bg-[#38BDF8]/10'
                      : 'border-[#1E293B] bg-[#060B14]/70'
                  }`}
                >
                  <Upload className="mb-3 h-7 w-7 text-[#38BDF8]" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#F8FAFC]">
                    Glissez une photo de vos pièces ici
                  </p>
                  <p className="mt-1 text-xs text-[#94A3B8]">
                    Astuce : disposez les pièces espacées sur une surface contrastée et bien éclairée.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-4 min-h-[40px] rounded-lg border border-[#334155] bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#E2E8F0] hover:border-[#38BDF8]/50 hover:text-white"
                  >
                    Choisir un fichier image
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {step === 'scanning' ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <div className="h-44 w-44">
                <HolographicSphere state="thinking" />
              </div>
              <p className="mt-3 flex items-center gap-2 text-base font-semibold text-[#CCFBF1]">
                <Loader2 className="h-4 w-4 animate-spin text-[#2DD4BF]" aria-hidden="true" />
                Identification des pièces en cours…
              </p>
              <p className="mt-2 max-w-md text-sm text-[#94A3B8]">
                Astra extrait le nom, la catégorie, la quantité estimée et un niveau de confiance. Vous validerez chaque ligne juste après.
              </p>
              <button
                type="button"
                onClick={() => {
                  abortRef.current?.abort();
                  setStep('capture');
                }}
                className="mt-6 min-h-[38px] rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
              >
                Annuler l’analyse
              </button>
            </div>
          ) : null}

          {step === 'validate' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
                <div className="space-y-2">
                  {imageDataUrl ? (
                    <div className="overflow-hidden rounded-lg border border-[#1E293B] bg-[#060B14]">
                      <img
                        src={imageDataUrl}
                        alt="Photo source analysée"
                        referrerPolicy="no-referrer"
                        className="max-h-52 w-full object-cover"
                      />
                    </div>
                  ) : null}
                  {sceneNote ? (
                    <p className="text-xs leading-relaxed text-[#94A3B8]">{sceneNote}</p>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setStep('capture')}
                    className="inline-flex w-full items-center justify-center rounded-lg border border-[#1E293B] bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
                  >
                    Reprendre une photo
                  </button>
                </div>

                <div className="min-w-0 space-y-3">
                  <div className="overflow-x-auto rounded-lg border border-[#1E293B]">
                    <table className="w-full min-w-[660px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#1E293B] bg-[#0F172A]/80 font-medium text-[#94A3B8]">
                          <th className="w-10 px-3 py-2.5 text-center">Garder</th>
                          <th className="px-3 py-2.5">Nom de la pièce</th>
                          <th className="w-36 px-3 py-2.5">Catégorie</th>
                          <th className="w-20 px-3 py-2.5 text-right">Qté</th>
                          <th className="w-36 px-3 py-2.5">Emplacement</th>
                          <th className="w-32 px-3 py-2.5">Confiance</th>
                          <th className="w-10 px-2 py-2.5" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#1E293B]">
                        {candidates.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-sm text-[#94A3B8]">
                              Aucune pièce détectée automatiquement. Ajoutez vos pièces manuellement ou reprenez une photo plus nette.
                            </td>
                          </tr>
                        ) : (
                          candidates.map((cand) => {
                            const confColor =
                              cand.confidence >= 80
                                ? 'text-[#34D399]'
                                : cand.confidence >= 55
                                  ? 'text-[#FBBF24]'
                                  : 'text-[#F87171]';

                            return (
                              <tr
                                key={cand.id}
                                className={
                                  cand.selected ? 'bg-[#0B1220]' : 'bg-[#060B14]/60 opacity-55'
                                }
                              >
                                <td className="px-3 py-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCandidates((prev) =>
                                        prev.map((c) =>
                                          c.id === cand.id ? { ...c, selected: !c.selected } : c,
                                        ),
                                      )
                                    }
                                    aria-label={`Valider ${cand.name}`}
                                    className={`inline-flex h-5 w-5 items-center justify-center rounded border ${
                                      cand.selected
                                        ? 'border-[#38BDF8] bg-[#38BDF8] text-[#060B14]'
                                        : 'border-[#334155] bg-[#060B14]'
                                    }`}
                                  >
                                    {cand.selected ? (
                                      <Check className="h-3 w-3" aria-hidden="true" />
                                    ) : null}
                                  </button>
                                </td>
                                <td className="px-3 py-2">
                                  <input
                                    type="text"
                                    value={cand.name}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setCandidates((prev) =>
                                        prev.map((c) =>
                                          c.id === cand.id ? { ...c, name: val } : c,
                                        ),
                                      );
                                    }}
                                    placeholder="Nom de la pièce"
                                    className="w-full rounded border border-[#1E293B] bg-[#060B14] px-2 py-1 text-xs font-medium text-[#F8FAFC]"
                                  />
                                  {cand.note ? (
                                    <p className="mt-1 text-[11px] text-[#64748B]">{cand.note}</p>
                                  ) : null}
                                </td>
                                <td className="px-3 py-2 align-top">
                                  <select
                                    value={cand.category}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setCandidates((prev) =>
                                        prev.map((c) =>
                                          c.id === cand.id ? { ...c, category: val } : c,
                                        ),
                                      );
                                    }}
                                    className="w-full rounded border border-[#1E293B] bg-[#060B14] px-2 py-1 text-xs text-[#E2E8F0]"
                                  >
                                    {categories.map((cat) => (
                                      <option key={cat} value={cat}>
                                        {cat}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-3 py-2 align-top">
                                  <input
                                    type="number"
                                    min={1}
                                    value={cand.quantity}
                                    onChange={(e) => {
                                      const val = Math.max(1, Number(e.target.value) || 1);
                                      setCandidates((prev) =>
                                        prev.map((c) =>
                                          c.id === cand.id ? { ...c, quantity: val } : c,
                                        ),
                                      );
                                    }}
                                    className="w-16 rounded border border-[#1E293B] bg-[#060B14] px-2 py-1 text-right font-mono text-xs tabular-nums text-[#F8FAFC]"
                                  />
                                </td>
                                <td className="px-3 py-2 align-top">
                                  <input
                                    type="text"
                                    value={cand.location}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setCandidates((prev) =>
                                        prev.map((c) =>
                                          c.id === cand.id ? { ...c, location: val } : c,
                                        ),
                                      );
                                    }}
                                    placeholder="Optionnel"
                                    className="w-full rounded border border-[#1E293B] bg-[#060B14] px-2 py-1 text-xs text-[#E2E8F0]"
                                  />
                                </td>
                                <td
                                  className={`px-3 py-2 align-top font-mono text-[11px] tabular-nums whitespace-nowrap ${confColor}`}
                                >
                                  {confidenceLabel(cand.confidence)}
                                </td>
                                <td className="px-2 py-2 align-top text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCandidates((prev) =>
                                        prev.filter((c) => c.id !== cand.id),
                                      )
                                    }
                                    aria-label="Rejeter cette ligne"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded text-[#64748B] hover:bg-[#450A0A]/60 hover:text-[#F87171]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddManualCandidate}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Ajouter une pièce oubliée
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E293B] bg-[#060B14]/70 px-6 py-4">
          <div className="text-xs text-[#94A3B8]">
            {step === 'validate' ? (
              <span className="tabular-nums">
                {selectedCount}{' '}
                {selectedCount > 1 ? 'pièces sélectionnées' : 'pièce sélectionnée'} pour enregistrement
              </span>
            ) : (
              <span>Les pièces identifiées seront d’abord soumises à votre validation.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                stopCamera();
                onClose();
              }}
              className="min-h-[40px] whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:text-white"
            >
              Annuler
            </button>

            {step === 'capture' ? (
              <button
                type="button"
                onClick={() => void handleRunScan()}
                disabled={!imageDataUrl}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] transition-colors hover:bg-[#7DD3FC] disabled:opacity-50"
              >
                Identifier les pièces
              </button>
            ) : null}

            {step === 'validate' ? (
              <button
                type="button"
                onClick={() => void handleCommit()}
                disabled={selectedCount === 0}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] transition-colors hover:bg-[#7DD3FC] disabled:opacity-50"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Enregistrer la sélection
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
