import { useEffect, useRef } from 'react';
import { SwitchCamera, VideoOff } from 'lucide-react';

interface LiveCameraPreviewProps {
  stream: MediaStream;
  facingMode: 'user' | 'environment';
  cameraLabel?: string;
  onSwitchCamera: () => void;
  onClose: () => void;
}

function shouldMirrorCamera(facingMode: 'user' | 'environment', label?: string): boolean {
  if (facingMode === 'environment') return false;
  if (!label) return true;
  return !/(back|rear|extern|usb|logitech|brio|c920|c922|elgato|obs|document|webcam)/i.test(label);
}

/**
 * Aperçu flottant compact de la caméra en direct envoyée à Ada (1 image/s).
 * Respecte l'esthétique holographique chanfreinée sans obstruer les panneaux.
 */
export function LiveCameraPreview({
  stream,
  facingMode,
  cameraLabel,
  onSwitchCamera,
  onClose,
}: LiveCameraPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mirror = shouldMirrorCamera(facingMode, cameraLabel);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    void el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [stream]);

  return (
    <div className="hud-panel fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-3 z-40 w-28 overflow-hidden bg-[#04161D]/90 shadow-[0_0_26px_rgba(45,212,191,0.28)] backdrop-blur-md sm:bottom-24 sm:left-4 sm:right-auto sm:w-44 lg:bottom-5 lg:left-5 lg:w-48">
      <svg
        className="pointer-events-none absolute inset-0 z-20 h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polygon
          points="7,0 93,0 100,9 100,91 93,100 7,100 0,91 0,9"
          fill="none"
          stroke="rgba(94, 234, 212, 0.72)"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      <div className="relative aspect-[4/3] w-full bg-[#020A0E]">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={`h-full w-full object-cover ${mirror ? 'scale-x-[-1]' : ''}`}
          aria-label="Aperçu caméra en direct vue par Astra"
        />

        {/* Indicateur discret en haut à gauche */}
        <div className="pointer-events-none absolute left-1.5 top-1.5 z-10 flex items-center gap-1 rounded bg-[#031117]/75 px-1.5 py-0.5 text-[9px] font-medium text-[#CCFBF1] backdrop-blur-sm sm:left-2 sm:top-2 sm:text-[10px]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#2DD4BF] shadow-[0_0_6px_#2DD4BF]" />
          Direct
        </div>

        {/* Contrôles tactiles au bas de l'aperçu */}
        <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-end gap-1.5 bg-gradient-to-t from-[#020B0F]/85 via-[#020B0F]/35 to-transparent p-1.5">
          <button
            type="button"
            onClick={onSwitchCamera}
            title="Changer de caméra"
            aria-label="Changer de caméra"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#051B22]/85 text-[#CCFBF1] transition-colors hover:bg-[#0D9488] sm:h-7 sm:w-7"
          >
            <SwitchCamera className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Couper la caméra"
            aria-label="Couper la caméra"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#051B22]/85 text-[#FECACA] transition-colors hover:bg-[#DC2626]/85 hover:text-white sm:h-7 sm:w-7"
          >
            <VideoOff className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
