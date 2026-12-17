import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, supabaseConfigured } from '../lib/supabase.js';

const AuthContext = createContext(null);

function getClient() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add the required values to your .env file.');
  }

  return supabase;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!supabase) return undefined;

    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthError('');
      setLoading(false);
    });

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;

      if (error) {
        setAuthError(error.message);
      }

      setUser(data.session?.user ?? null);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      authError,
      signIn: async (email, password) => {
        const { data, error } = await getClient().auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;
        return data;
      },
      signUp: async (email, password, fullName) => {
        const { data, error } = await getClient().auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
          },
        });

        if (error) throw error;
        return data;
      },
      signOut: async () => {
        const { error } = await getClient().auth.signOut();
        if (error) throw error;
      },
      updateProfile: async (profile) => {
        const { data, error } = await getClient().auth.updateUser({
          data: profile,
        });

        if (error) throw error;
        setUser(data.user);
        return data.user;
      },
    }),
    [user, loading, authError],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
