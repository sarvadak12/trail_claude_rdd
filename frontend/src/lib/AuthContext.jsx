import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabaseClient'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [authUser, setAuthUser] = useState(null)
  const [sessionChecked, setSessionChecked] = useState(false)
  // Which user id the loaded profile belongs to (so we know when it is stale/loading).
  const [profile, setProfile] = useState({ id: null, role: null, fullName: null })

  // 1. Track the Supabase session.
  useEffect(() => {
    let isMounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        setAuthUser(data?.session?.user ?? null)
        setSessionChecked(true)
      }
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (isMounted) setAuthUser(session?.user ?? null)
    })

    return () => {
      isMounted = false
      listener?.subscription?.unsubscribe()
    }
  }, [])

  // 2. Load the role from public.profiles. A Supabase user's own `role` field is always
  //    "authenticated", so it can never tell us who is an admin.
  const userId = authUser?.id ?? null
  useEffect(() => {
    if (!userId) return undefined
    let cancelled = false

    supabase
      .from('profiles')
      .select('role, full_name')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setProfile({ id: userId, role: data?.role ?? 'user', fullName: data?.full_name ?? null })
      })
      .catch(() => {
        if (!cancelled) setProfile({ id: userId, role: 'user', fullName: null })
      })

    return () => {
      cancelled = true
    }
  }, [userId])

  const profileLoading = !!userId && profile.id !== userId
  const isLoadingAuth = !sessionChecked || profileLoading

  const user = useMemo(
    () => (authUser ? { ...authUser, role: profile.id === authUser.id ? profile.role : 'user' } : null),
    [authUser, profile]
  )

  const signUp = (email, password, fullName) =>
    supabase.auth.signUp({
      email,
      password,
      options: fullName ? { data: { full_name: fullName } } : undefined,
    })
  const signIn = (email, password) => supabase.auth.signInWithPassword({ email, password })
  const signOut = () => supabase.auth.signOut()
  const navigateToLogin = () => { window.location.href = '/login' }

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated: !!user,
      isAdmin: user?.role === 'admin',
      isLoadingAuth,
      isLoadingPublicSettings: false,
      authError: null,
      authChecked: !isLoadingAuth,
      signUp,
      signIn,
      signOut,
      navigateToLogin,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext) ?? {
    user: null,
    isAuthenticated: false,
    isAdmin: false,
    isLoadingAuth: false,
    isLoadingPublicSettings: false,
    authError: null,
    authChecked: true,
    navigateToLogin: () => {},
  }
}
