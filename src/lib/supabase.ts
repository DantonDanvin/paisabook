import 'expo-sqlite/localStorage/install';
import { createClient } from '@supabase/supabase-js';

import { timedFetch } from './timed-fetch';

// Android/iOS client. The web build uses supabase.web.ts instead.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  global: { fetch: timedFetch },
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
