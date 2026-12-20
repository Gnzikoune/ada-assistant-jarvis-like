import { useState } from 'react';
import { Lock, Loader2, ShieldCheck } from 'lucide-react';
import { apiLoginPasscode, apiSetupPasscode, ClientApiError, type QuotaStatus } from '../lib/api';

interface AuthGateProps {
  mode: 'setup' | 'login';
  envManaged: boolean;
  onAuthenticated: (quota?: QuotaStatus, envManaged?: boolean) => void;
}

/**
 * Écran holographique d'accès personnel d'Ada :
 * - En premier démarrage sans ADA_ACCESS_PASSCODE côté serveur : création unique du code.
 * - Sinon : déverrouillage sécurisé avec jeton Bearer conservé uniquement en mémoire.
 */
export function AuthGate({ mode, envManaged, onAuthenticated }: AuthGateProps) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = passcode.trim();
    if (mode === 'setup') {
      if (trimmed.length < 6) {
        setError('Choisissez un code d’accès d’au moins 6 caractères.');
        return;
      }
      if (trimmed !== confirmPasscode.trim()) {
        setError('Les deux codes ne correspondent pas.');
        return;
      }
    } else if (!trimmed) {
      setError('Saisissez votre code d’accès.');
      return;
    }

    setBusy(true);
    try {
      const res =
        mode === 'setup'
          ? await apiSetupPasscode(trimmed)
          : await apiLoginPasscode(trimmed);
      setPasscode('');
      setConfirmPasscode('');
      onAuthenticated(res.quota, res.envManaged);
    } catch (err) {
      setError(
        err instanceof ClientApiError
          ? err.message
          : 'Impossible de vérifier le code d’accès pour le moment.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#03090E]/92 p-4 backdrop-blur-xl">
      <div className="hud-panel relative w-full max-w-md overflow-hidden bg-gradient-to-br from-[#06212C]/95 via-[#04141C]/95 to-[#031018]/98 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.7),0_0_50px_rgba(45,212,191,0.18)] sm:p-7">
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polygon
            points="4,0 96,0 100,4 100,96 96,100 4,100 0,96 0,4"
            fill="none"
            stroke="rgba(45, 212, 191, 0.72)"
            strokeWidth="1.2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        <div className="relative z-10 space-y-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#5EEAD4]/40 bg-[#0A2C36]/80 text-[#5EEAD4]">
              {mode === 'setup' ? (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-[#F0FDFA]">
                {mode === 'setup' ? 'Protéger l’accès à Astra' : 'Déverrouiller Astra'}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[#99F6E4]/75">
                {mode === 'setup'
                  ? 'Créez un code d’accès personnel pour empêcher toute utilisation non autorisée des appels vocaux et IA.'
                  : 'Saisissez votre code d’accès personnel pour ouvrir une session sécurisée.'}
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            <div>
              <label
                htmlFor="ada-passcode-input"
                className="mb-1.5 block text-xs font-medium text-[#CCFBF1]"
              >
                {mode === 'setup' ? 'Nouveau code d’accès (6 caractères min.)' : 'Code d’accès'}
              </label>
              <input
                id="ada-passcode-input"
                type="password"
                autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                autoFocus
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••••"
                className="h-11 w-full rounded-lg border border-[#2DD4BF]/40 bg-[#020B0F]/90 px-3.5 text-base text-[#ECFEFF] placeholder:text-[#5EEAD4]/35 focus:border-[#5EEAD4] focus:outline-none sm:text-sm"
              />
            </div>

            {mode === 'setup' ? (
              <div>
                <label
                  htmlFor="ada-passcode-confirm"
                  className="mb-1.5 block text-xs font-medium text-[#CCFBF1]"
                >
                  Confirmer le code d’accès
                </label>
                <input
                  id="ada-passcode-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="••••••••"
                  className="h-11 w-full rounded-lg border border-[#2DD4BF]/40 bg-[#020B0F]/90 px-3.5 text-base text-[#ECFEFF] placeholder:text-[#5EEAD4]/35 focus:border-[#5EEAD4] focus:outline-none sm:text-sm"
                />
              </div>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="rounded-lg border border-[#F87171]/45 bg-[#2C0B0E]/80 px-3 py-2 text-xs text-[#FECACA]"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[#5EEAD4] bg-gradient-to-r from-[#0D9488]/85 to-[#0891B2]/80 px-4 text-sm font-semibold text-[#F0FDFA] shadow-[0_0_24px_rgba(45,212,191,0.28)] transition-colors hover:from-[#14B8A6] hover:to-[#06B6D4] disabled:opacity-60"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Vérification…
                </>
              ) : mode === 'setup' ? (
                'Activer la protection et ouvrir Astra'
              ) : (
                'Déverrouiller'
              )}
            </button>
          </form>

          {!envManaged && mode === 'setup' ? (
            <p className="text-[11px] leading-relaxed text-[#99F6E4]/65">
              Pour conserver ce code après un redémarrage du serveur (notamment sur Render), définissez aussi la variable{' '}
              <span className="font-mono text-[#CCFBF1]">ADA_ACCESS_PASSCODE</span> dans les secrets de votre hébergeur.
            </p>
          ) : (
            <p className="text-[11px] text-[#99F6E4]/60">
              Le jeton de session reste uniquement en mémoire et n’est jamais stocké dans le navigateur.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
