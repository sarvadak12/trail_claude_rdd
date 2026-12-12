import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import {
  authLogin, authLogout, authMe, authRegister, authResendLogin, authResendVerification,
  authVerifyEmail, authVerifyLogin,
} from '@/services/api'
import { getToken, onTokenChange, setToken } from '@/lib/authStore'
import { checkLoginResponse, checkRegisterResponse, explainAuthError } from '@/lib/authFlow'

const AuthContext = createContext(null)

/*
 * Sign-in flow (all checks happen on the backend):
 *   signIn(email, password)        -> { data: { otpRequired, challengeId, email, expiresIn, resendIn } }
 *                                     No session yet: the backend has only emailed a 6-digit code.
 *   verifyLoginCode(challenge, code) -> stores the session token; the user is signed in from here on.
 *
 * Registration flow:
 *   signUp(email, password, name)  -> account created UNVERIFIED, verification email sent (no token)
 *   verifyEmail({ email, code } | { token }) -> account verified; the user then signs in (with a code).
 *
 * The challenge id lives only in the sign-in screen's React state; codes are never stored anywhere.
 */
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
      if (err?.status === 401) setToken(null) // expired, revoked or issued before sign-in codes existed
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
      // Only a real sign-in challenge opens the code screen (an outdated backend answers with a token instead).
      return { data: checkLoginResponse(await authLogin(email, password)), error: null }
    } catch (error) {
      return { data: null, error: explainAuthError(error) }
    }
  }

  const verifyLoginCode = async (challengeId, code) => {
    try {
      const { token, user: u } = await authVerifyLogin(challengeId, code)
      setToken(token)
      setUser(u)
      return { data: { user: u }, error: null }
    } catch (error) {
      return { data: null, error: explainAuthError(error) }
    }
  }

  const resendLoginCode = async (challengeId) => {
    try {
      return { data: await authResendLogin(challengeId), error: null }
    } catch (error) {
      return { data: null, error: explainAuthError(error) }
    }
  }

  const signUp = async (email, password, fullName) => {
    try {
      return { data: checkRegisterResponse(await authRegister(email, password, fullName)), error: null }
    } catch (error) {
      return { data: null, error: explainAuthError(error) }
    }
  }

  const verifyEmail = async (args) => {
    try {
      return { data: await authVerifyEmail(args), error: null }
    } catch (error) {
      return { data: null, error: explainAuthError(error) }
    }
  }

  const resendVerification = async (email) => {
    try {
      return { data: await authResendVerification(email), error: null }
    } catch (error) {
      return { data: null, error: explainAuthError(error) }
    }
  }

  const signOut = async () => {
    try {
      if (getToken()) await authLogout() // ends the session on the server too
    } catch {
      /* offline: the token is still removed from this browser */
    }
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
      verifyLoginCode,
      resendLoginCode,
      verifyEmail,
      resendVerification,
      signOut,
      logout: signOut,
      refreshUser: refresh,
      navigateToLogin,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

const unavailable = async () => ({ data: null, error: new Error('Auth is not available.') })

export function useAuth() {
  return useContext(AuthContext) ?? {
    user: null,
    isAuthenticated: false,
    isAdmin: false,
    isLoadingAuth: false,
    isLoadingPublicSettings: false,
    authError: null,
    authChecked: true,
    signIn: unavailable,
    signUp: unavailable,
    verifyLoginCode: unavailable,
    resendLoginCode: unavailable,
    verifyEmail: unavailable,
    resendVerification: unavailable,
    signOut: async () => ({ error: null }),
    logout: async () => ({ error: null }),
    navigateToLogin: () => {},
  }
}
