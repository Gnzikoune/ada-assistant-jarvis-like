import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { AudioProcessingSettings } from '../types/ada';
import { apiRequestLiveToken, ClientApiError, type QuotaStatus } from './api';
import {
  loadAudioSettings,
  loadPreferredCameraId,
  loadPreferredMicId,
  saveAudioSettings,
  savePreferredCameraId,
  savePreferredMicId,
} from './storage';

export type AdaLiveStatus =
  | 'disconnected'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'thinking'
  | 'error';

export type AdaConnectionPhase = 'mic' | 'ticket' | 'websocket' | 'upstream' | null;

export interface AdaLiveToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
}

export type CameraDeviceOption = MediaDeviceOption;

interface UseAdaLiveOptions {
  getContextSummary: () => string;
  onToolCall: (call: AdaLiveToolCall) => Promise<Record<string, unknown>>;
  onTurnMessage?: (role: 'user' | 'ada', text: string) => void;
  onQuotaUpdate?: (quota: QuotaStatus) => void;
}

interface UseAdaLiveResult {
  status: AdaLiveStatus;
  connectionPhase: AdaConnectionPhase;
  isActive: boolean;
  muted: boolean;
  reconnectingAttempt: number;
  videoEnabled: boolean;
  videoStream: MediaStream | null;
  facingMode: 'user' | 'environment';
  videoDevices: MediaDeviceOption[];
  audioDevices: MediaDeviceOption[];
  selectedCameraId: string;
  selectedMicId: string;
  audioSettings: AudioProcessingSettings;
  activeCameraId: string;
  activeCameraLabel: string;
  activeMicLabel: string;
  inputTranscript: string;
  outputTranscript: string;
  error: string | null;
  videoError: string | null;
  disconnectedByVoice: boolean;
  energyRef: MutableRefObject<number>;
  start: (options?: { withVideo?: boolean }) => Promise<void>;
  stop: () => void;
  requestGracefulStop: (fromVoice?: boolean) => void;
  toggleMute: () => void;
  toggleVideo: (force?: boolean) => Promise<boolean>;
  switchCamera: () => Promise<void>;
  selectCamera: (deviceId: string) => Promise<void>;
  selectMic: (deviceId: string) => Promise<void>;
  updateAudioSettings: (next: Partial<AudioProcessingSettings>) => void;
  refreshVideoDevices: () => Promise<void>;
  refreshAudioDevices: () => Promise<void>;
  sendText: (text: string) => boolean;
  sendContext: (summary: string) => void;
}

const TARGET_INPUT_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const VIDEO_FRAME_INTERVAL_MS = 1000;
const VIDEO_MAX_WIDTH = 640;
const MAX_WS_BUFFERED_BYTES = 256 * 1024;
const MOBILE_MAX_WS_BUFFERED_BYTES = 128 * 1024;
const MAX_RECONNECT_ATTEMPTS = 2;
const READY_TIMEOUT_MS = 25_000;
const WORKLET_TIMEOUT_MS = 4_500;

function isConstrainedNetwork(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia && window.matchMedia('(max-width: 1023px)').matches) return true;
  const conn = (
    navigator as Navigator & {
      connection?: { type?: string; effectiveType?: string; saveData?: boolean };
    }
  ).connection;
  if (!conn) return false;
  return (
    Boolean(conn.saveData) ||
    conn.type === 'cellular' ||
    conn.effectiveType === '2g' ||
    conn.effectiveType === 'slow-2g' ||
    conn.effectiveType === '3g'
  );
}

function createAudioContextSafe(
  AudioCtxCtor: typeof AudioContext,
  preferredSampleRate: number,
): AudioContext {
  try {
    return new AudioCtxCtor({ sampleRate: preferredSampleRate });
  } catch {
    return new AudioCtxCtor();
  }
}

function loadWorkletWithTimeout(
  worklet: AudioWorklet,
  url: string,
  timeoutMs: number,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('AudioWorklet timeout'));
    }, timeoutMs);
    worklet
      .addModule(url)
      .then(() => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve();
      })
      .catch((err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

function downsampleFloat32(
  input: Float32Array,
  sourceRate: number,
  targetRate: number,
): Float32Array {
  if (sourceRate === targetRate || sourceRate <= targetRate) {
    return input;
  }
  const ratio = sourceRate / targetRate;
  const outputLength = Math.floor(input.length / ratio);
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j];
      count += 1;
    }
    result[i] = count > 0 ? sum / count : input[start] ?? 0;
  }
  return result;
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(i * 2, int16, true);
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const floats = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i += 1) {
    floats[i] = view.getInt16(i * 2, true) / 32768;
  }
  return floats;
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sumSq += samples[i] * samples[i];
  }
  return Math.min(1, Math.sqrt(sumSq / samples.length) * 3.8);
}

function formatMicError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Accès au microphone refusé. Autorisez le micro dans votre navigateur pour discuter avec Astra.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Aucun microphone détecté sur cet appareil.';
    }
    if (name === 'NotReadableError') {
      return 'Le microphone est déjà utilisé par une autre application.';
    }
  }
  return 'Impossible d’ouvrir le microphone pour la discussion vocale.';
}

function formatCameraError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Accès à la caméra refusé. Autorisez la caméra dans votre navigateur pour montrer votre atelier à Astra.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Aucune caméra détectée sur cet appareil.';
    }
    if (name === 'NotReadableError') {
      return 'La caméra est déjà utilisée par une autre application.';
    }
  }
  return 'Impossible d’ouvrir la caméra pour la vision en direct.';
}

export function useAdaLive({
  getContextSummary,
  onToolCall,
  onTurnMessage,
  onQuotaUpdate,
}: UseAdaLiveOptions): UseAdaLiveResult {
  const [status, setStatus] = useState<AdaLiveStatus>('disconnected');
  const [connectionPhase, setConnectionPhase] = useState<AdaConnectionPhase>(null);
  const [muted, setMuted] = useState(false);
  const [reconnectingAttempt, setReconnectingAttempt] = useState(0);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceOption[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceOption[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>(() => loadPreferredCameraId());
  const [selectedMicId, setSelectedMicId] = useState<string>(() => loadPreferredMicId());
  const [audioSettings, setAudioSettings] = useState<AudioProcessingSettings>(() =>
    loadAudioSettings(),
  );
  const [activeCameraId, setActiveCameraId] = useState('');
  const [activeCameraLabel, setActiveCameraLabel] = useState('');
  const [activeMicLabel, setActiveMicLabel] = useState('');
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [disconnectedByVoice, setDisconnectedByVoice] = useState(false);

  const energyRef = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const captureNodeRef = useRef<AudioNode | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const mutedRef = useRef(false);
  const readyRef = useRef(false);
  const statusRef = useRef<AdaLiveStatus>('disconnected');
  const toolInFlightRef = useRef(0);
  const turnJustResetOutputRef = useRef(false);
  const getContextRef = useRef(getContextSummary);
  const onToolCallRef = useRef(onToolCall);
  const onTurnMessageRef = useRef(onTurnMessage);
  const onQuotaUpdateRef = useRef(onQuotaUpdate);
  const currentInputTurnRef = useRef('');
  const currentOutputTurnRef = useRef('');
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoCaptureElRef = useRef<HTMLVideoElement | null>(null);
  const videoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoIntervalRef = useRef<number | null>(null);
  const videoEnabledRef = useRef(false);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const selectedCameraIdRef = useRef<string>(loadPreferredCameraId());
  const selectedMicIdRef = useRef<string>(loadPreferredMicId());
  const audioSettingsRef = useRef<AudioProcessingSettings>(loadAudioSettings());
  const videoDevicesRef = useRef<MediaDeviceOption[]>([]);
  const activeCameraIdRef = useRef('');
  const disconnectPendingRef = useRef(false);
  const disconnectTurnDoneRef = useRef(false);
  const disconnectHasAudioRef = useRef(false);
  const disconnectFromVoiceRef = useRef(false);
  const intentionalStopRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectCountRef = useRef(0);
  const lastStartWithVideoRef = useRef(true);
  const disconnectTimerRef = useRef<number | null>(null);
  const disconnectAfterAudioTimerRef = useRef<number | null>(null);
  const readyTimeoutRef = useRef<number | null>(null);
  const connectAttemptIdRef = useRef(0);
  const unlockAudioHandlerRef = useRef<(() => void) | null>(null);
  const startRef = useRef<((options?: { withVideo?: boolean; isReconnect?: boolean }) => Promise<void>) | null>(null);

  useEffect(() => {
    getContextRef.current = getContextSummary;
  }, [getContextSummary]);

  useEffect(() => {
    onToolCallRef.current = onToolCall;
  }, [onToolCall]);

  useEffect(() => {
    onTurnMessageRef.current = onTurnMessage;
  }, [onTurnMessage]);

  useEffect(() => {
    onQuotaUpdateRef.current = onQuotaUpdate;
  }, [onQuotaUpdate]);

  const flushTurnBuffers = useCallback((mode: 'user' | 'ada' | 'both') => {
    if (mode === 'user' || mode === 'both') {
      const text = currentInputTurnRef.current.trim();
      currentInputTurnRef.current = '';
      if (text) {
        onTurnMessageRef.current?.('user', text);
      }
    }
    if (mode === 'ada' || mode === 'both') {
      const text = currentOutputTurnRef.current.trim();
      currentOutputTurnRef.current = '';
      if (text) {
        onTurnMessageRef.current?.('ada', text);
      }
    }
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const setStatusSync = useCallback((next: AdaLiveStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const stopPlaybackQueue = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Déjà arrêté
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    energyRef.current = 0;
  }, []);

  const refreshVideoDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label.trim() || `Caméra ${idx + 1}`,
        }));
      videoDevicesRef.current = cams;
      setVideoDevices(cams);
    } catch {
      // Ignorer silencieusement
    }
  }, []);

  const refreshAudioDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label.trim() || `Microphone ${idx + 1}`,
        }));
      setAudioDevices(mics);
    } catch {
      // Ignorer silencieusement
    }
  }, []);

  useEffect(() => {
    void refreshVideoDevices();
    void refreshAudioDevices();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return;
    const onChange = () => {
      void refreshVideoDevices();
      void refreshAudioDevices();
    };
    navigator.mediaDevices.addEventListener('devicechange', onChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', onChange);
    };
  }, [refreshAudioDevices, refreshVideoDevices]);

  const stopVideoCapture = useCallback(() => {
    videoEnabledRef.current = false;
    if (videoIntervalRef.current !== null) {
      window.clearInterval(videoIntervalRef.current);
      videoIntervalRef.current = null;
    }
    if (videoCaptureElRef.current) {
      videoCaptureElRef.current.pause();
      videoCaptureElRef.current.srcObject = null;
      videoCaptureElRef.current = null;
    }
    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.stop();
      }
      videoStreamRef.current = null;
    }
    activeCameraIdRef.current = '';
    setActiveCameraId('');
    setActiveCameraLabel('');
    setVideoStream(null);
    setVideoEnabled(false);
  }, []);

  const sendCurrentVideoFrame = useCallback(() => {
    if (!readyRef.current || !videoEnabledRef.current) return;
    const wsCur = wsRef.current;
    const videoEl = videoCaptureElRef.current;
    if (!wsCur || wsCur.readyState !== WebSocket.OPEN || !videoEl) return;
    if (wsCur.bufferedAmount > MAX_WS_BUFFERED_BYTES) return;
    if (videoEl.readyState < 2 || videoEl.videoWidth === 0 || videoEl.videoHeight === 0) return;

    const scale = Math.min(1, VIDEO_MAX_WIDTH / videoEl.videoWidth);
    const width = Math.max(160, Math.round(videoEl.videoWidth * scale));
    const height = Math.max(120, Math.round(videoEl.videoHeight * scale));

    let canvas = videoCanvasRef.current;
    if (!canvas) {
      canvas = document.createElement('canvas');
      videoCanvasRef.current = canvas;
    }
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    const base64 = dataUrl.split(',')[1];
    if (base64) {
      wsCur.send(JSON.stringify({ type: 'video', data: base64, mimeType: 'image/jpeg' }));
    }
  }, []);

  const startVideoCapture = useCallback(
    async (mode?: 'user' | 'environment', explicitDeviceId?: string): Promise<boolean> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setVideoError('Ce navigateur ne permet pas la capture vidéo en direct.');
        return false;
      }

      const targetMode = mode ?? facingModeRef.current;
      const targetDeviceId =
        explicitDeviceId !== undefined ? explicitDeviceId : selectedCameraIdRef.current;

      stopVideoCapture();
      setVideoError(null);

      let camStream: MediaStream | null = null;
      try {
        if (targetDeviceId) {
          try {
            camStream = await navigator.mediaDevices.getUserMedia({
              video: {
                deviceId: { exact: targetDeviceId },
                width: { ideal: 640 },
                height: { ideal: 480 },
              },
              audio: false,
            });
          } catch (exactErr) {
            const errName =
              exactErr && typeof exactErr === 'object' && 'name' in exactErr
                ? String((exactErr as { name?: unknown }).name)
                : '';
            if (errName !== 'OverconstrainedError' && errName !== 'NotFoundError') {
              throw exactErr;
            }
          }
        }

        if (!camStream) {
          camStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: targetMode },
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
            audio: false,
          });
        }
      } catch (err) {
        setVideoError(formatCameraError(err));
        return false;
      }

      const track = camStream.getVideoTracks()[0];
      const trackSettings = track?.getSettings?.();
      const resolvedId = trackSettings?.deviceId ?? '';
      const resolvedLabel = track?.label?.trim() ?? '';

      const videoEl = document.createElement('video');
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.srcObject = camStream;
      await videoEl.play().catch(() => {});

      videoStreamRef.current = camStream;
      videoCaptureElRef.current = videoEl;
      videoEnabledRef.current = true;
      facingModeRef.current = targetMode;
      activeCameraIdRef.current = resolvedId;
      setFacingMode(targetMode);
      setActiveCameraId(resolvedId);
      setActiveCameraLabel(resolvedLabel);
      setVideoStream(camStream);
      setVideoEnabled(true);

      void refreshVideoDevices();
      sendCurrentVideoFrame();
      videoIntervalRef.current = window.setInterval(
        sendCurrentVideoFrame,
        VIDEO_FRAME_INTERVAL_MS,
      );
      return true;
    },
    [refreshVideoDevices, sendCurrentVideoFrame, stopVideoCapture],
  );

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const clearDisconnectTimers = useCallback(() => {
    if (disconnectTimerRef.current !== null) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    if (disconnectAfterAudioTimerRef.current !== null) {
      window.clearTimeout(disconnectAfterAudioTimerRef.current);
      disconnectAfterAudioTimerRef.current = null;
    }
    disconnectPendingRef.current = false;
    disconnectTurnDoneRef.current = false;
    disconnectHasAudioRef.current = false;
  }, []);

  const removeAudioUnlockListeners = useCallback(() => {
    const handler = unlockAudioHandlerRef.current;
    if (!handler) return;
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
    unlockAudioHandlerRef.current = null;
  }, []);

  const clearReadyTimeout = useCallback(() => {
    if (readyTimeoutRef.current !== null) {
      window.clearTimeout(readyTimeoutRef.current);
      readyTimeoutRef.current = null;
    }
  }, []);

  const teardownResources = useCallback(() => {
    flushTurnBuffers('both');
    readyRef.current = false;
    toolInFlightRef.current = 0;
    clearReadyTimeout();
    clearDisconnectTimers();
    removeAudioUnlockListeners();
    stopVideoCapture();
    stopPlaybackQueue();

    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // Ignorer
      }
      workletNodeRef.current = null;
    }

    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.onaudioprocess = null;
      try {
        scriptProcessorRef.current.disconnect();
      } catch {
        // Ignorer
      }
      scriptProcessorRef.current = null;
    }

    if (captureNodeRef.current) {
      try {
        captureNodeRef.current.disconnect();
      } catch {
        // Ignorer
      }
      captureNodeRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignorer
      }
      sourceNodeRef.current = null;
    }

    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignorer
      }
      silentGainRef.current = null;
    }

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    setActiveMicLabel('');

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close();
      }
    }

    energyRef.current = 0;
    setConnectionPhase(null);
  }, [
    clearDisconnectTimers,
    clearReadyTimeout,
    flushTurnBuffers,
    removeAudioUnlockListeners,
    stopPlaybackQueue,
    stopVideoCapture,
  ]);

  const stop = useCallback(() => {
    intentionalStopRef.current = true;
    connectAttemptIdRef.current += 1;
    clearReconnectTimer();
    clearReadyTimeout();
    reconnectCountRef.current = 0;
    setReconnectingAttempt(0);
    const wasVoice = disconnectFromVoiceRef.current;
    disconnectFromVoiceRef.current = false;
    teardownResources();
    setMuted(false);
    mutedRef.current = false;
    setOutputTranscript('');
    setInputTranscript('');
    if (wasVoice) {
      setDisconnectedByVoice(true);
    }
    setStatusSync('disconnected');
  }, [clearReadyTimeout, clearReconnectTimer, setStatusSync, teardownResources]);

  const scheduleReconnect = useCallback(() => {
    if (intentionalStopRef.current || disconnectPendingRef.current) return;
    if (reconnectCountRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setReconnectingAttempt(0);
      setError('Connexion vocale interrompue après plusieurs tentatives. Touchez la sphère pour reprendre.');
      setStatusSync('error');
      return;
    }
    const nextAttempt = reconnectCountRef.current + 1;
    reconnectCountRef.current = nextAttempt;
    setReconnectingAttempt(nextAttempt);
    const delayMs = nextAttempt === 1 ? 1500 : 4000;
    setStatusSync('connecting');
    clearReconnectTimer();
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = null;
      if (intentionalStopRef.current) return;
      void startRef.current?.({
        withVideo: lastStartWithVideoRef.current,
        isReconnect: true,
      });
    }, delayMs);
  }, [clearReconnectTimer, setStatusSync]);

  const finishGracefulDisconnectSoon = useCallback(() => {
    if (disconnectAfterAudioTimerRef.current !== null) {
      window.clearTimeout(disconnectAfterAudioTimerRef.current);
    }
    disconnectAfterAudioTimerRef.current = window.setTimeout(() => {
      stop();
    }, 550);
  }, [stop]);

  const requestGracefulStop = useCallback(
    (fromVoice = true) => {
      if (statusRef.current === 'disconnected') return;
      intentionalStopRef.current = true;
      clearReconnectTimer();
      disconnectPendingRef.current = true;
      disconnectTurnDoneRef.current = false;
      disconnectHasAudioRef.current = false;
      disconnectFromVoiceRef.current = fromVoice;
      mutedRef.current = true;

      if (disconnectTimerRef.current !== null) {
        window.clearTimeout(disconnectTimerRef.current);
      }
      disconnectTimerRef.current = window.setTimeout(() => {
        stop();
      }, 9000);
    },
    [clearReconnectTimer, stop],
  );

  const playPcmChunk = useCallback(
    (base64: string) => {
      const ctx = outputCtxRef.current;
      if (!ctx) return;

      const floats = pcm16Base64ToFloat32(base64);
      if (floats.length === 0) return;

      if (disconnectPendingRef.current) {
        disconnectHasAudioRef.current = true;
        if (disconnectAfterAudioTimerRef.current !== null) {
          window.clearTimeout(disconnectAfterAudioTimerRef.current);
          disconnectAfterAudioTimerRef.current = null;
        }
      }

      const buffer = ctx.createBuffer(1, floats.length, OUTPUT_SAMPLE_RATE);
      buffer.copyToChannel(floats, 0);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);

      const startAt = Math.max(nextStartTimeRef.current, ctx.currentTime + 0.02);
      nextStartTimeRef.current = startAt + buffer.duration;
      activeSourcesRef.current.add(src);
      energyRef.current = Math.max(energyRef.current, computeRms(floats));

      if (toolInFlightRef.current === 0) {
        setStatusSync('speaking');
      }

      src.onended = () => {
        activeSourcesRef.current.delete(src);
        try {
          src.disconnect();
        } catch {
          // Ignorer
        }
        if (activeSourcesRef.current.size === 0 && readyRef.current) {
          energyRef.current = 0;
          if (
            disconnectPendingRef.current &&
            disconnectTurnDoneRef.current &&
            disconnectHasAudioRef.current
          ) {
            finishGracefulDisconnectSoon();
            return;
          }
          setStatusSync(toolInFlightRef.current > 0 ? 'thinking' : 'listening');
        }
      };

      src.start(startAt);
    },
    [finishGracefulDisconnectSoon, setStatusSync],
  );

  const openMicStream = useCallback(async (): Promise<MediaStream> => {
    const dsp = audioSettingsRef.current;
    const preferredMic = selectedMicIdRef.current;
    const baseConstraints: MediaTrackConstraints = {
      echoCancellation: dsp.echoCancellation,
      noiseSuppression: dsp.noiseSuppression,
      autoGainControl: dsp.autoGainControl,
    };

    if (preferredMic) {
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: {
            ...baseConstraints,
            deviceId: { exact: preferredMic },
          },
        });
      } catch (err) {
        const errName =
          err && typeof err === 'object' && 'name' in err
            ? String((err as { name?: unknown }).name)
            : '';
        // Repli automatique si le microphone externe (ex. BM-800/V8) est débranché.
        if (errName !== 'OverconstrainedError' && errName !== 'NotFoundError') {
          throw err;
        }
      }
    }

    return navigator.mediaDevices.getUserMedia({ audio: baseConstraints });
  }, []);

  const start = useCallback(
    async (options?: { withVideo?: boolean; isReconnect?: boolean }) => {
      if (
        !options?.isReconnect &&
        (statusRef.current === 'connecting' ||
          statusRef.current === 'listening' ||
          statusRef.current === 'speaking' ||
          statusRef.current === 'thinking')
      ) {
        if (options?.withVideo && !videoEnabledRef.current) {
          await startVideoCapture();
        }
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        const msg = 'Ce navigateur ne permet pas la capture audio en temps réel.';
        setError(msg);
        setStatusSync('error');
        return;
      }

      intentionalStopRef.current = false;
      const attemptId = ++connectAttemptIdRef.current;
      clearReconnectTimer();
      clearReadyTimeout();
      if (!options?.isReconnect) {
        reconnectCountRef.current = 0;
        setReconnectingAttempt(0);
      }
      lastStartWithVideoRef.current = Boolean(options?.withVideo);

      setError(null);
      setVideoError(null);
      setDisconnectedByVoice(false);
      disconnectFromVoiceRef.current = false;
      clearDisconnectTimers();
      setInputTranscript('');
      setOutputTranscript('');
      currentInputTurnRef.current = '';
      currentOutputTurnRef.current = '';
      turnJustResetOutputRef.current = false;
      setConnectionPhase('mic');
      setStatusSync('connecting');

      const constrained = isConstrainedNetwork();
      const maxBufferedBytes = constrained
        ? MOBILE_MAX_WS_BUFFERED_BYTES
        : MAX_WS_BUFFERED_BYTES;
      const shouldStartVideoAfterReady = Boolean(options?.withVideo) && !constrained;

      // 1. Créer et déverrouiller les AudioContext dans le geste utilisateur (critique sur mobile).
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      if (!AudioCtxCtor) {
        setConnectionPhase(null);
        setError('Ce navigateur ne prend pas en charge l’audio temps réel.');
        setReconnectingAttempt(0);
        setStatusSync('error');
        return;
      }

      let inputCtx: AudioContext;
      let outputCtx: AudioContext;
      try {
        inputCtx = createAudioContextSafe(AudioCtxCtor, TARGET_INPUT_RATE);
        outputCtx = createAudioContextSafe(AudioCtxCtor, OUTPUT_SAMPLE_RATE);
        void Promise.all([
          inputCtx.state === 'suspended' ? inputCtx.resume().catch(() => {}) : Promise.resolve(),
          outputCtx.state === 'suspended' ? outputCtx.resume().catch(() => {}) : Promise.resolve(),
        ]);
      } catch {
        setConnectionPhase(null);
        setError('Impossible d’initialiser le moteur audio sur cet appareil.');
        setReconnectingAttempt(0);
        setStatusSync('error');
        return;
      }

      const closeContextsEarly = () => {
        void inputCtx.close().catch(() => {});
        void outputCtx.close().catch(() => {});
      };

      // 2. Ouvrir UNIQUEMENT le microphone avant le ticket WS (la caméra ne bloque jamais la voix).
      let stream: MediaStream;
      try {
        stream = await openMicStream();
      } catch (err) {
        closeContextsEarly();
        if (attemptId !== connectAttemptIdRef.current || intentionalStopRef.current) {
          return;
        }
        setConnectionPhase(null);
        setError(`[MIC] ${formatMicError(err)}`);
        setReconnectingAttempt(0);
        setStatusSync('error');
        return;
      }

      if (attemptId !== connectAttemptIdRef.current || intentionalStopRef.current) {
        for (const track of stream.getTracks()) track.stop();
        closeContextsEarly();
        return;
      }

      const micTrack = stream.getAudioTracks()[0];
      setActiveMicLabel(micTrack?.label?.trim() ?? '');
      void refreshAudioDevices();

      // 3. Demander le ticket WebSocket éphémère juste avant l'ouverture du socket.
      setConnectionPhase('ticket');
      let wsTicket = '';
      try {
        const ticketRes = await apiRequestLiveToken();
        wsTicket = ticketRes.token;
        if (ticketRes.quota) {
          onQuotaUpdateRef.current?.(ticketRes.quota);
        }
      } catch (err) {
        for (const track of stream.getTracks()) track.stop();
        closeContextsEarly();
        if (attemptId !== connectAttemptIdRef.current || intentionalStopRef.current) {
          return;
        }
        const message =
          err instanceof ClientApiError
            ? err.message
            : 'Impossible d’ouvrir une session vocale sécurisée.';
        setConnectionPhase(null);
        setError(`[TICKET] ${message}`);
        setReconnectingAttempt(0);
        setStatusSync('error');
        return;
      }

      if (attemptId !== connectAttemptIdRef.current || intentionalStopRef.current) {
        for (const track of stream.getTracks()) track.stop();
        closeContextsEarly();
        return;
      }

      try {
        if (inputCtx.state === 'suspended' || outputCtx.state === 'suspended') {
          const unlock = () => {
            void inputCtxRef.current?.resume().catch(() => {});
            void outputCtxRef.current?.resume().catch(() => {});
            removeAudioUnlockListeners();
          };
          removeAudioUnlockListeners();
          unlockAudioHandlerRef.current = unlock;
          window.addEventListener('pointerdown', unlock, { passive: true });
          window.addEventListener('keydown', unlock, { passive: true });
        }

        micStreamRef.current = stream;
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;

        setConnectionPhase('websocket');
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(
          `${proto}//${window.location.host}/api/live?token=${encodeURIComponent(wsTicket)}`,
        );
        wsRef.current = ws;

        let openedOnce = false;
        let ackedOnce = false;
        let erroredBeforeReady = false;

        // Délai maximal pour éviter de rester bloqué sur « Connexion en cours » en données mobiles.
        readyTimeoutRef.current = window.setTimeout(() => {
          if (wsRef.current !== ws || readyRef.current || intentionalStopRef.current) return;
          teardownResources();
          setReconnectingAttempt(0);
          setError(
            !openedOnce || !ackedOnce
              ? '[WS-BLOQUÉ] Votre réseau mobile bloque ou ralentit le flux vocal temps réel. Essayez en Wi-Fi ou avec un VPN/autre opérateur.'
              : '[ASTRA-DÉLAI] Le canal vocal est ouvert mais Astra a mis trop de temps à répondre. Réessayez dans un instant.',
          );
          setStatusSync('error');
        }, READY_TIMEOUT_MS);

        ws.onopen = () => {
          openedOnce = true;
          setConnectionPhase('upstream');
          const rawContext = getContextRef.current();
          // Contexte initial allégé sur mobile/4G pour franchir les premiers paquets TCP rapidement.
          const initialContext = constrained ? rawContext.slice(0, 4000) : rawContext;
          ws.send(
            JSON.stringify({
              type: 'start',
              context: initialContext,
            }),
          );
        };

        ws.onmessage = (event) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          if (msg.type === 'ws_ack') {
            ackedOnce = true;
            setConnectionPhase('upstream');
            return;
          }

          if (msg.type === 'ready') {
            clearReadyTimeout();
            setConnectionPhase(null);
            readyRef.current = true;
            reconnectCountRef.current = 0;
            setReconnectingAttempt(0);
            setStatusSync('listening');
            if (shouldStartVideoAfterReady && !videoEnabledRef.current) {
              void startVideoCapture();
            } else if (videoEnabledRef.current) {
              sendCurrentVideoFrame();
            }
            return;
          }

          if (msg.type === 'audio' && typeof msg.data === 'string') {
            playPcmChunk(msg.data);
            return;
          }

          if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
            const text = msg.text;
            if (turnJustResetOutputRef.current) {
              flushTurnBuffers('ada');
              currentInputTurnRef.current = text;
              turnJustResetOutputRef.current = false;
              setInputTranscript(text);
            } else {
              currentInputTurnRef.current = currentInputTurnRef.current
                ? `${currentInputTurnRef.current}${text}`
                : text;
              setInputTranscript(currentInputTurnRef.current);
            }
            return;
          }

          if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
            const text = msg.text;
            if (currentInputTurnRef.current.trim()) {
              flushTurnBuffers('user');
            }
            currentOutputTurnRef.current = currentOutputTurnRef.current
              ? `${currentOutputTurnRef.current}${text}`
              : text;
            setOutputTranscript(currentOutputTurnRef.current);
            return;
          }

          if (msg.type === 'interrupted') {
            stopPlaybackQueue();
            if (currentOutputTurnRef.current.trim().length >= 3) {
              flushTurnBuffers('ada');
            } else {
              currentOutputTurnRef.current = '';
            }
            setOutputTranscript('');
            if (readyRef.current) {
              setStatusSync('listening');
            }
            return;
          }

          if (msg.type === 'turn_complete') {
            flushTurnBuffers('both');
            turnJustResetOutputRef.current = true;
            if (disconnectPendingRef.current) {
              if (!disconnectHasAudioRef.current) {
                return;
              }
              disconnectTurnDoneRef.current = true;
              if (activeSourcesRef.current.size === 0) {
                finishGracefulDisconnectSoon();
              }
              return;
            }
            if (activeSourcesRef.current.size === 0 && readyRef.current) {
              setStatusSync(toolInFlightRef.current > 0 ? 'thinking' : 'listening');
            }
            return;
          }

          if (
            msg.type === 'tool_call' &&
            typeof msg.id === 'string' &&
            typeof msg.name === 'string'
          ) {
            const call: AdaLiveToolCall = {
              id: msg.id,
              name: msg.name,
              args:
                typeof msg.args === 'object' && msg.args !== null
                  ? (msg.args as Record<string, unknown>)
                  : {},
            };
            toolInFlightRef.current += 1;
            setStatusSync('thinking');

            void onToolCallRef
              .current(call)
              .then((response) => {
                if (wsRef.current?.readyState === WebSocket.OPEN) {
                  wsRef.current.send(
                    JSON.stringify({
                      type: 'tool_response',
                      id: call.id,
                      name: call.name,
                      response,
                    }),
                  );
                }
              })
              .catch((err: unknown) => {
                if (wsRef.current?.readyState === WebSocket.OPEN) {
                  wsRef.current.send(
                    JSON.stringify({
                      type: 'tool_response',
                      id: call.id,
                      name: call.name,
                      response: {
                        ok: false,
                        error: err instanceof Error ? err.message : 'Erreur lors de l’action.',
                      },
                    }),
                  );
                }
              })
              .finally(() => {
                toolInFlightRef.current = Math.max(0, toolInFlightRef.current - 1);
                if (readyRef.current) {
                  if (activeSourcesRef.current.size > 0) {
                    setStatusSync('speaking');
                  } else {
                    setStatusSync('listening');
                  }
                }
              });
            return;
          }

          if (msg.type === 'error' && typeof msg.message === 'string') {
            setError(msg.message);
            teardownResources();
            setStatusSync('error');
            return;
          }

          if (msg.type === 'closed') {
            if (statusRef.current !== 'error') {
              teardownResources();
              if (!intentionalStopRef.current && !disconnectPendingRef.current) {
                scheduleReconnect();
              } else {
                setStatusSync('disconnected');
              }
            }
          }
        };

        ws.onerror = () => {
          if (wsRef.current !== ws || intentionalStopRef.current) return;
          if (!readyRef.current) {
            erroredBeforeReady = true;
          }
          teardownResources();
          if (erroredBeforeReady && reconnectCountRef.current >= 1) {
            setReconnectingAttempt(0);
            setError(
              openedOnce || ackedOnce
                ? '[WS-COUPURE] La liaison vocale s’est interrompue avant de démarrer. Réessayez ou passez en Wi-Fi.'
                : '[WS-BLOQUÉ] Impossible d’ouvrir le flux vocal sécurisé sur ce réseau mobile. Votre opérateur filtre peut-être les WebSockets.',
            );
            setStatusSync('error');
            return;
          }
          scheduleReconnect();
        };

        ws.onclose = (ev) => {
          if (wsRef.current !== ws) return;
          const wasReady = readyRef.current;
          teardownResources();
          if (intentionalStopRef.current || disconnectPendingRef.current) {
            if (statusRef.current !== 'error') {
              setStatusSync('disconnected');
            }
            return;
          }
          if (statusRef.current !== 'error') {
            if (!wasReady && reconnectCountRef.current >= 1) {
              setReconnectingAttempt(0);
              setError(
                ev.code && ev.code !== 1000
                  ? `[WS-${ev.code}] Connexion vocale interrompue avant de démarrer sur ce réseau mobile.`
                  : '[WS-FERMÉ] La connexion vocale n’a pas pu s’établir sur ce réseau mobile.',
              );
              setStatusSync('error');
              return;
            }
            scheduleReconnect();
          }
        };

        const sendPcmFrame = (raw: Float32Array) => {
          if (!readyRef.current || mutedRef.current) return;
          const wsCur = wsRef.current;
          if (!wsCur || wsCur.readyState !== WebSocket.OPEN) return;
          // Contrôle de congestion WebSocket pour éviter toute accumulation de buffers audio.
          if (wsCur.bufferedAmount > maxBufferedBytes) return;

          const rms = computeRms(raw);
          if (activeSourcesRef.current.size === 0) {
            energyRef.current = rms;
          }

          if (rms > 0.14 && turnJustResetOutputRef.current && activeSourcesRef.current.size === 0) {
            turnJustResetOutputRef.current = false;
            setOutputTranscript('');
          }

          const pcmSamples = downsampleFloat32(raw, inputCtx.sampleRate, TARGET_INPUT_RATE);
          const base64 = float32ToPcm16Base64(pcmSamples);
          wsCur.send(JSON.stringify({ type: 'audio', data: base64 }));
        };

        const sourceNode = inputCtx.createMediaStreamSource(stream);
        const silentGain = inputCtx.createGain();
        silentGain.gain.value = 0;

        let captureNode: AudioNode | null = null;
        if (typeof AudioWorkletNode !== 'undefined' && inputCtx.audioWorklet) {
          try {
            await loadWorkletWithTimeout(
              inputCtx.audioWorklet,
              '/audio-pcm-processor.js',
              WORKLET_TIMEOUT_MS,
            );
            if (attemptId !== connectAttemptIdRef.current || intentionalStopRef.current) {
              return;
            }
            const worklet = new AudioWorkletNode(inputCtx, 'ada-pcm-capture');
            worklet.port.onmessage = (evt: MessageEvent<Float32Array>) => {
              if (evt.data instanceof Float32Array) {
                sendPcmFrame(evt.data);
              }
            };
            workletNodeRef.current = worklet;
            captureNode = worklet;
          } catch {
            // Repli discret sur ScriptProcessorNode si AudioWorklet échoue ou expire sur mobile.
          }
        }
        if (attemptId !== connectAttemptIdRef.current || intentionalStopRef.current) {
          return;
        }

        if (!captureNode) {
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processor.onaudioprocess = (e) => {
            sendPcmFrame(e.inputBuffer.getChannelData(0));
          };
          scriptProcessorRef.current = processor;
          captureNode = processor;
        }

        sourceNode.connect(captureNode);
        captureNode.connect(silentGain);
        silentGain.connect(inputCtx.destination);

        sourceNodeRef.current = sourceNode;
        captureNodeRef.current = captureNode;
        silentGainRef.current = silentGain;
      } catch {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        teardownResources();
        setError('Erreur d’initialisation audio. Réessayez dans un instant.');
        setReconnectingAttempt(0);
        setStatusSync('error');
      }
    },
    [
      clearDisconnectTimers,
      clearReadyTimeout,
      clearReconnectTimer,
      finishGracefulDisconnectSoon,
      flushTurnBuffers,
      openMicStream,
      playPcmChunk,
      refreshAudioDevices,
      removeAudioUnlockListeners,
      scheduleReconnect,
      sendCurrentVideoFrame,
      setStatusSync,
      startVideoCapture,
      stopPlaybackQueue,
      stopVideoCapture,
      teardownResources,
    ],
  );

  useEffect(() => {
    startRef.current = start;
  }, [start]);

  const toggleVideo = useCallback(
    async (force?: boolean): Promise<boolean> => {
      const wantOn = typeof force === 'boolean' ? force : !videoEnabledRef.current;
      if (!wantOn) {
        stopVideoCapture();
        return false;
      }
      if (statusRef.current === 'disconnected' || statusRef.current === 'error') {
        await start({ withVideo: true });
        return videoEnabledRef.current;
      }
      return startVideoCapture();
    },
    [start, startVideoCapture, stopVideoCapture],
  );

  const selectCamera = useCallback(
    async (deviceId: string) => {
      selectedCameraIdRef.current = deviceId;
      setSelectedCameraId(deviceId);
      savePreferredCameraId(deviceId);
      if (videoEnabledRef.current) {
        await startVideoCapture(facingModeRef.current, deviceId);
      }
    },
    [startVideoCapture],
  );

  const selectMic = useCallback(
    async (deviceId: string) => {
      selectedMicIdRef.current = deviceId;
      setSelectedMicId(deviceId);
      savePreferredMicId(deviceId);
      if (
        statusRef.current === 'listening' ||
        statusRef.current === 'speaking' ||
        statusRef.current === 'thinking'
      ) {
        const hadVideo = videoEnabledRef.current;
        teardownResources();
        await start({ withVideo: hadVideo, isReconnect: true });
      }
    },
    [start, teardownResources],
  );

  const updateAudioSettings = useCallback(
    (patch: Partial<AudioProcessingSettings>) => {
      const next: AudioProcessingSettings = {
        ...audioSettingsRef.current,
        ...patch,
      };
      audioSettingsRef.current = next;
      setAudioSettings(next);
      saveAudioSettings(next);
    },
    [],
  );

  const switchCamera = useCallback(async () => {
    const devices = videoDevicesRef.current;
    if (devices.length >= 2) {
      const currentId = activeCameraIdRef.current || selectedCameraIdRef.current;
      const currentIndex = devices.findIndex((d) => d.deviceId === currentId);
      const next = devices[(currentIndex + 1) % devices.length];
      await selectCamera(next.deviceId);
      return;
    }
    const nextMode: 'user' | 'environment' =
      facingModeRef.current === 'user' ? 'environment' : 'user';
    await startVideoCapture(nextMode, '');
  }, [selectCamera, startVideoCapture]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (next && activeSourcesRef.current.size === 0) {
        energyRef.current = 0;
      }
      return next;
    });
  }, []);

  const sendText = useCallback(
    (text: string): boolean => {
      const trimmed = text.trim();
      if (!trimmed) return false;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN || !readyRef.current) {
        return false;
      }
      flushTurnBuffers('ada');
      currentInputTurnRef.current = '';
      onTurnMessageRef.current?.('user', trimmed);
      setInputTranscript(trimmed);
      setOutputTranscript('');
      turnJustResetOutputRef.current = false;
      ws.send(JSON.stringify({ type: 'text', text: trimmed }));
      return true;
    },
    [flushTurnBuffers],
  );

  const sendContext = useCallback((summary: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !readyRef.current) return;
    if (ws.bufferedAmount > MAX_WS_BUFFERED_BYTES) return;
    ws.send(JSON.stringify({ type: 'context', summary }));
  }, []);

  useEffect(() => {
    return () => {
      intentionalStopRef.current = true;
      clearReconnectTimer();
      teardownResources();
    };
  }, [clearReconnectTimer, teardownResources]);

  const isActive =
    status === 'connecting' ||
    status === 'listening' ||
    status === 'speaking' ||
    status === 'thinking';

  return {
    status,
    connectionPhase,
    isActive,
    muted,
    reconnectingAttempt,
    videoEnabled,
    videoStream,
    facingMode,
    videoDevices,
    audioDevices,
    selectedCameraId,
    selectedMicId,
    audioSettings,
    activeCameraId,
    activeCameraLabel,
    activeMicLabel,
    inputTranscript,
    outputTranscript,
    error,
    videoError,
    disconnectedByVoice,
    energyRef,
    start,
    stop,
    requestGracefulStop,
    toggleMute,
    toggleVideo,
    switchCamera,
    selectCamera,
    selectMic,
    updateAudioSettings,
    refreshVideoDevices,
    refreshAudioDevices,
    sendText,
    sendContext,
  };
}
