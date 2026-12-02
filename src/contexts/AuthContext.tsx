import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import * as Linking from 'expo-linking';
import type { SignInCredentials } from '@/repositories/interfaces';
import { getActiveRepositories } from '@/repositories/supabaseRepository';
import type { AuthSession, UserProfile, UserSettings } from '@/types/finance';

interface AuthContextValue {
  session: AuthSession | null;
  user: UserProfile | null;
  userSettings: UserSettings | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPasswordRecovery: boolean;
  authError: string | null;
  clearAuthError: () => void;
  dismissPasswordRecovery: () => void;
  signIn: (credentials: SignInCredentials) => Promise<AuthSession>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<UserProfile>;
  updateUserSettings: (patch: Partial<UserSettings>) => Promise<UserSettings | null>;
  requestPasswordReset: (email: string) => Promise<void>;
  completePasswordRecovery: (newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function parseAuthParamsFromUrl(url: string): {
  accessToken?: string;
  refreshToken?: string;
  type?: string;
} {
  try {
    const hashIndex = url.indexOf('#');
    const queryIndex = url.indexOf('?');
    const combined = [
      queryIndex !== -1
        ? url.slice(queryIndex + 1, hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : undefined)
        : '',
      hashIndex !== -1 ? url.slice(hashIndex + 1) : '',
    ]
      .filter(Boolean)
      .join('&');

    if (!combined) return {};
    const params = new URLSearchParams(combined);
    return {
      accessToken: params.get('access_token') ?? undefined,
      refreshToken: params.get('refresh_token') ?? undefined,
      type: params.get('type') ?? undefined,
    };
  } catch {
    return {};
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const repos = useMemo(() => getActiveRepositories(), []);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [userSettings, setUserSettings] = useState<UserSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadSettingsForUser = useCallback(
    async (userId?: string) => {
      if (!userId || !repos.auth.getUserSettings) {
        setUserSettings(null);
        return;
      }
      try {
        const loaded = await repos.auth.getUserSettings(userId);
        setUserSettings(loaded);
      } catch {
        // Non-fatal: keep defaults if settings fetch fails
      }
    },
    [repos],
  );

  const handleDeepLinkUrl = useCallback(
    async (url: string | null) => {
      if (!url || !repos.auth.setSessionFromTokens) return;
      const { accessToken, refreshToken, type } = parseAuthParamsFromUrl(url);
      if (accessToken && refreshToken) {
        try {
          const next = await repos.auth.setSessionFromTokens(
            accessToken,
            refreshToken,
          );
          if (next) {
            setSession(next);
            void loadSettingsForUser(next.user.id);
          }
          if (type === 'recovery' || url.includes('reset-password')) {
            setIsPasswordRecovery(true);
          }
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Unable to verify recovery link.',
          );
        }
      }
    },
    [repos, loadSettingsForUser],
  );

  useEffect(() => {
    let active = true;

    repos.auth
      .getSession()
      .then((loaded) => {
        if (!active) return;
        setSession(loaded);
        if (loaded?.user.id) {
          void loadSettingsForUser(loaded.user.id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'Session check failed.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    void Linking.getInitialURL().then((initialUrl) => {
      if (active) {
        void handleDeepLinkUrl(initialUrl);
      }
    });

    const urlSub = Linking.addEventListener('url', ({ url }) => {
      if (active) {
        void handleDeepLinkUrl(url);
      }
    });

    const unsubscribeAuth = repos.auth.onAuthStateChange
      ? repos.auth.onAuthStateChange((nextSession) => {
          if (!active) return;
          setSession(nextSession);
          if (nextSession?.user.id) {
            void loadSettingsForUser(nextSession.user.id);
          } else {
            setUserSettings(null);
          }
        })
      : undefined;

    return () => {
      active = false;
      urlSub.remove();
      unsubscribeAuth?.();
    };
  }, [repos, loadSettingsForUser, handleDeepLinkUrl]);

  const signIn = useCallback(
    async (credentials: SignInCredentials) => {
      setAuthError(null);
      const next = await repos.auth.signIn(credentials);
      setSession(next);
      void loadSettingsForUser(next.user.id);
      return next;
    },
    [repos, loadSettingsForUser],
  );

  const signOut = useCallback(async () => {
    setAuthError(null);
    await repos.auth.signOut();
    setSession(null);
    setUserSettings(null);
    setIsPasswordRecovery(false);
  }, [repos]);

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      const updated = await repos.auth.updateProfile(patch);
      setSession((prev) => (prev ? { ...prev, user: updated } : prev));
      return updated;
    },
    [repos],
  );

  const updateUserSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const userId = session?.user.id;
      if (!userId || !repos.auth.updateUserSettings) return null;
      const updated = await repos.auth.updateUserSettings(userId, patch);
      setUserSettings(updated);
      return updated;
    },
    [repos, session?.user.id],
  );

  const requestPasswordReset = useCallback(
    async (email: string) => {
      if (!repos.auth.requestPasswordReset) {
        throw new Error('Password reset is only available in Supabase Cloud mode.');
      }
      await repos.auth.requestPasswordReset(email);
    },
    [repos],
  );

  const completePasswordRecovery = useCallback(
    async (newPassword: string) => {
      if (!repos.auth.completePasswordRecovery) {
        throw new Error('Password recovery is only available in Supabase Cloud mode.');
      }
      await repos.auth.completePasswordRecovery(newPassword);
      setIsPasswordRecovery(false);
    },
    [repos],
  );

  const refreshProfile = useCallback(async () => {
    const loaded = await repos.auth.getSession();
    if (loaded) {
      setSession(loaded);
      await loadSettingsForUser(loaded.user.id);
    }
  }, [repos, loadSettingsForUser]);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        userSettings,
        isAuthenticated: Boolean(session?.isAuthenticated),
        isLoading,
        isPasswordRecovery,
        authError,
        clearAuthError: () => setAuthError(null),
        dismissPasswordRecovery: () => setIsPasswordRecovery(false),
        signIn,
        signOut,
        updateProfile,
        updateUserSettings,
        requestPasswordReset,
        completePasswordRecovery,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
