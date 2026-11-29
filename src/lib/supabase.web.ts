import { createClient } from '@supabase/supabase-js';

import { timedFetch } from './timed-fetch';

// Web/PWA client: same database as the Android app, session kept in the browser's localStorage.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  global: { fetch: timedFetch },
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
  },
});
