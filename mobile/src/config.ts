/**
 * The shop's server. It is fixed in the app, so nobody types it in.
 * Set it here, or at build time with EXPO_PUBLIC_API_URL=https://… (Expo bakes it into the app).
 * Android release builds need https://; plain http:// only works in development.
 */
export const API_URL: string = (process.env.EXPO_PUBLIC_API_URL || 'https://shop.naeemkhan.xyz').replace(/\/+$/, '');
