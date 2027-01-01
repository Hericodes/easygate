import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { forgetOpenedEvents } from "../hooks/useEventTool";
import { api, ApiError, setApiToken, setUnauthorizedHandler } from "../lib/api";
import { googleSignIn } from "../lib/google";
import { clearUserCache, tokenStore } from "../lib/storage";
import type { User } from "../lib/types";

type AuthState = {
  /** null = signed out. */
  user: User | null;
  /** True until the saved token has been checked on launch. */
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  /** "Continue with Google" (signs up too). False if they closed the browser or cancelled. */
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  /** Re-reads the account from /api/auth/me (e.g. after confirming an email). */
  refreshUser: () => Promise<void>;
  /** Stores a new token (the API issues one after a password change; older ones stop working). */
  replaceToken: (token: string) => Promise<void>;
  setUser: (user: User) => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const signOut = useCallback(async () => {
    setApiToken(null);
    setUser(null);
    forgetOpenedEvents();
    await Promise.all([tokenStore.clear(), clearUserCache()]);
  }, []);

  const startSession = useCallback(async (token: string) => {
    setApiToken(token);
    try {
      const { user: me } = await api.me();
      if (!me) throw new ApiError("We couldn't sign you in. Please try again.", 401);
      await tokenStore.set(token);
      setUser(me);
    } catch (err) {
      setApiToken(null);
      throw err;
    }
  }, []);

  // A 401 on any request means the token no longer works (expired, or the password changed elsewhere).
  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  // On launch: restore the saved token and check it's still good.
  useEffect(() => {
    (async () => {
      try {
        const token = await tokenStore.get();
        if (!token) return;
        setApiToken(token);
        try {
          const { user: me } = await api.me();
          if (me) setUser(me);
          else await signOut(); // the server didn't accept the token
        } catch (err) {
          // Offline at launch: stay signed in with a placeholder so cached tickets still open.
          if (err instanceof ApiError && err.isNetwork) {
            setUser({ id: "", name: "", email: "", role: "STUDENT", emailVerifiedAt: null });
          }
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [signOut]);

  // Stable callbacks, so screens can use them in effect dependencies without re-running.
  const signIn = useCallback(
    async (email: string, password: string) => {
      const { token } = await api.login(email.trim(), password);
      await startSession(token);
    },
    [startSession],
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const { token } = await api.signup(name.trim(), email.trim(), password);
      await startSession(token);
    },
    [startSession],
  );

  const signInWithGoogle = useCallback(async () => {
    const token = await googleSignIn();
    if (!token) return false;
    await startSession(token);
    return true;
  }, [startSession]);

  const refreshUser = useCallback(async () => {
    const { user: me } = await api.me();
    if (me) setUser(me);
    else await signOut();
  }, [signOut]);

  const replaceToken = useCallback(async (token: string) => {
    setApiToken(token);
    await tokenStore.set(token);
  }, []);

  const value = useMemo<AuthState>(
    () => ({ user, loading, signIn, signUp, signInWithGoogle, signOut, refreshUser, replaceToken, setUser }),
    [user, loading, signIn, signUp, signInWithGoogle, signOut, refreshUser, replaceToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
