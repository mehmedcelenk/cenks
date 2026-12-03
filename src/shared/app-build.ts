declare const __APP_BUILD__: string | undefined;

/** Derleme zamanı (epoch saniye). Sunucu, bundan eski istemcileri sınıf işlemlerinden çıkarır. */
export const APP_BUILD: number = typeof __APP_BUILD__ === 'string' ? Number(__APP_BUILD__) || 0 : 0;

/** Supabase CORS'unun izin verdiği `x-client-info` başlığı; sunucu sürümü buradan okur. */
export const CLIENT_INFO_HEADER = 'x-client-info';
export const clientInfoValue = (build: number = APP_BUILD): string => `ortaklar-build/${build}`;
