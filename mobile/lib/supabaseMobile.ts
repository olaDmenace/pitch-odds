import 'react-native-url-polyfill/auto'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'

// Same Supabase project as the website; anon key under RLS, session persisted on-device.
// Sign-in is email OTP (6-digit code) — no deep-link dance, works identically on both platforms.
export const supabase = createClient(
  'https://cakudffxumjeqfefhtme.supabase.co',
  // The anon key is public by design (same key ships in the website bundle); RLS is the gate.
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNha3VkZmZ4dW1qZXFmZWZodG1lIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE5MzgxMDEsImV4cCI6MjA5NzUxNDEwMX0.LGZ03zrMLYRKqp2h_e45ki_xWuc7tT3Q8uqV4JwzHgM',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
)
