/* ──────────────────────────────────────────────────────
 *  App Configuration
 *  Centralized settings for easy modification
 * ────────────────────────────────────────────────────── */

export const CONFIG = {
  // Brand & UI Settings
  APP_TITLE: 'دُورَك | نظام إدارة الصالونات',
  APP_BRAND: 'دُورَك',
  GREETING: 'صباح الفل، <span>يا محترم</span>',

  // Supabase (Cloud & SaaS)
  SUPABASE_URL: import.meta.env?.VITE_SUPABASE_URL || 'https://zrhxmqwijrtjjvtvkaej.supabase.co',
  SUPABASE_ANON_KEY: import.meta.env?.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpyaHhtcXdpanJ0amp2dHZrYWVqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU0NDU0NzAsImV4cCI6MjEwMTAyMTQ3MH0.lUMJFA-PpXeZcpbrnSPivImFGULR615-WK-4PUEh6Tw',

  // Database Settings
  DB_NAME: 'BarberQueueDB',
  DB_VERSION: 4,

  // App Behavior
  AUTO_REFRESH_INTERVAL_MS: 60000, // 1 minute

  // Default Initial Settings (if no settings found)
  DEFAULT_SETTINGS: {
    chairs: 2,
    tips: true,
    services: [
      { id: 'hair', name: 'قص شعر', price: 50 },
      { id: 'beard', name: 'حلاقة ذقن موس', price: 20 },
      { id: 'both', name: 'قص + ذقن', price: 60 },
    ],
    barbers: [
      { id: 'barber-1', name: 'كريم' },
      { id: 'barber-2', name: 'عمر' },
    ],
  },

  // Storage Keys (Legacy)
  LEGACY_STORAGE_KEY: 'barber-queue-phase-one'
};
