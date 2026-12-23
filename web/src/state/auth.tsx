import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { doc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { setApiAuthHooks } from '../api/client.ts';
import { auth, db, handleFirestoreError, OperationType } from '../firebase.ts';

export interface UserPreferencesDoc {
  uid: string;
  ownerId: string;
  theme: 'auto' | 'light' | 'dark';
  privacyMode: boolean;
  defaultBasis: 'bill' | 'purchase';
  paymentDailyLimitCents: number;
  updatedAt: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  authError: string | null;
  embeddedFallbackUrl: string | null;
  preferences: UserPreferencesDoc | null;
  prefsLoaded: boolean;
  signInWithGoogle: () => Promise<User | null>;
  ensureSignedIn: () => Promise<string | null>;
  signOutUser: () => Promise<void>;
  savePreferences: (
    patch: Partial<
      Pick<UserPreferencesDoc, 'theme' | 'privacyMode' | 'defaultBasis' | 'paymentDailyLimitCents'>
    >,
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeLocalhostUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    return standaloneUrl.toString();
  }
  return null;
}

function isEmbeddedFrame(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

async function getReadyIdToken(forceRefresh = false): Promise<string | null> {
  await auth.authStateReady();
  return auth.currentUser ? auth.currentUser.getIdToken(forceRefresh) : null;
}

// Register immediately at module load so no child effect ever fires before auth hydration.
setApiAuthHooks({
  getToken: getReadyIdToken,
  ensureSignedIn: async () => getReadyIdToken(),
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [embeddedFallbackUrl, setEmbeddedFallbackUrl] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<UserPreferencesDoc | null>(null);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  useEffect(() => {
    const redirected = normalizeLocalhostUrl();
    if (redirected) {
      window.location.replace(redirected);
      return;
    }

    let unsubPrefs: Unsubscribe | null = null;
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      unsubPrefs?.();
      unsubPrefs = null;
      setUser(u);
      setLoading(false);
      if (!u) {
        setPreferences(null);
        setPrefsLoaded(false);
        return;
      }
      setEmbeddedFallbackUrl(null);
      setAuthError(null);
      const path = `user_preferences/${u.uid}`;
      unsubPrefs = onSnapshot(
        doc(db, 'user_preferences', u.uid),
        (snap) => {
          setPreferences(snap.exists() ? (snap.data() as UserPreferencesDoc) : null);
          setPrefsLoaded(true);
        },
        (err) => {
          setPrefsLoaded(true);
          handleFirestoreError(err, OperationType.GET, path);
        },
      );
    });

    return () => {
      unsubPrefs?.();
      unsubAuth();
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    const redirected = normalizeLocalhostUrl();
    if (redirected) {
      window.location.replace(redirected);
      return null;
    }
    const currentUrl = typeof window !== 'undefined' ? window.location.href : '';
    if (isEmbeddedFrame()) {
      setEmbeddedFallbackUrl(currentUrl);
      setAuthError('O login com Google exige abrir esta página fora do quadro embutido.');
      return null;
    }
    try {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      setEmbeddedFallbackUrl(null);
      return cred.user;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setEmbeddedFallbackUrl(currentUrl);
        setAuthError(
          code === 'auth/unauthorized-domain'
            ? 'Domínio ainda propagando para login. Aguarde até 1 minuto e recarregue ou abra no navegador.'
            : 'Não foi possível concluir a janela de login. Tente novamente ou abra no navegador.',
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Falha ao entrar com Google.');
      }
      return null;
    }
  }, []);

  const ensureSignedIn = useCallback(async (): Promise<string | null> => {
    const active = auth.currentUser ?? (await signInWithGoogle());
    if (!active) return null;
    return active.getIdToken();
  }, [signInWithGoogle]);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
  }, []);

  const savePreferences = useCallback(
    async (
      patch: Partial<
        Pick<UserPreferencesDoc, 'theme' | 'privacyMode' | 'defaultBasis' | 'paymentDailyLimitCents'>
      >,
    ) => {
      const active = auth.currentUser ?? (await signInWithGoogle());
      if (!active) return;
      if (auth.currentUser && !prefsLoaded) return;
      const path = `user_preferences/${active.uid}`;
      const next: UserPreferencesDoc = {
        uid: active.uid,
        ownerId: active.uid,
        theme: patch.theme ?? preferences?.theme ?? 'auto',
        privacyMode: patch.privacyMode ?? preferences?.privacyMode ?? false,
        defaultBasis: patch.defaultBasis ?? preferences?.defaultBasis ?? 'bill',
        paymentDailyLimitCents: patch.paymentDailyLimitCents ?? preferences?.paymentDailyLimitCents ?? 500000,
        updatedAt: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, 'user_preferences', active.uid), next);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [preferences, prefsLoaded, signInWithGoogle],
  );

  useEffect(() => {
    setApiAuthHooks({
      getToken: getReadyIdToken,
      ensureSignedIn,
    });
  }, [ensureSignedIn]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      authError,
      embeddedFallbackUrl,
      preferences,
      prefsLoaded,
      signInWithGoogle,
      ensureSignedIn,
      signOutUser,
      savePreferences,
    }),
    [
      user,
      loading,
      authError,
      embeddedFallbackUrl,
      preferences,
      prefsLoaded,
      signInWithGoogle,
      ensureSignedIn,
      signOutUser,
      savePreferences,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
