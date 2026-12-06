import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authLogin, authMe, authRegister } from '@/services/api'
import { getToken, onTokenChange, setToken } from '@/lib/authStore'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [checking, setChecking] = useState(true)

  // Load the signed-in user from the stored token (and again whenever it changes).
  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null)
      setChecking(false)
      return
    }
    try {
      setUser(await authMe())
    } catch (err) {
      if (err?.status === 401) setToken(null) // expired or invalid
      setUser(null)
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    return onTokenChange(() => refresh())
  }, [refresh])

  // Same { data, error } shape the pages already expect.
  const signIn = async (email, password) => {
    try {
      const { token, user: u } = await authLogin(email, password)
      setToken(token)
      setUser(u)
      return { data: { user: u }, error: null }
    } catch (error) {
      return { data: null, error }
    }
  }

  const signUp = async (email, password, fullName) => {
    try {
      const { token, user: u } = await authRegister(email, password, fullName)
      setToken(token)
      setUser(u)
      return { data: { user: u }, error: null }
    } catch (error) {
      return { data: null, error }
    }
  }

  const signOut = async () => {
    setToken(null)
    setUser(null)
    return { error: null }
  }

  const navigateToLogin = () => { window.location.href = '/login' }

  return (
    <AuthContext.Provider value={{
      user,
      isAuthenticated: !!user,
      isAdmin: user?.role === 'admin',
      isLoadingAuth: checking,
      isLoadingPublicSettings: false,
      authError: null,
      authChecked: !checking,
      signUp,
      signIn,
      signOut,
      logout: signOut,
      refreshUser: refresh,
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
    signIn: async () => ({ error: new Error('Auth is not available.') }),
    signUp: async () => ({ error: new Error('Auth is not available.') }),
    signOut: async () => ({ error: null }),
    logout: async () => ({ error: null }),
    navigateToLogin: () => {},
  }
}
