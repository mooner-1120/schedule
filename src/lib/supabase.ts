import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** 서버 설정이 없으면 null → 앱은 로그인 없이 이 기기에만 저장하는 모드로 동작 */
export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: {
          // 해시 라우터(#/today)와 겹치지 않도록 ?code= 로 돌아오는 PKCE 방식
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: 'study-planner:auth',
        },
      })
    : null;

export const appUrl = () => new URL(import.meta.env.BASE_URL, window.location.origin).toString();
