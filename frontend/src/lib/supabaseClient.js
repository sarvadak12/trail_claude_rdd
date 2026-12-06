import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || ''
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || ''

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    // Must be true: the password-reset email link returns to /reset-password with the
    // session in the URL, and supabase.auth.updateUser() fails with
    // "Auth session missing" unless the client reads it from there.
    detectSessionInUrl: true,
  },
})
