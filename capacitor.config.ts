import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'com.pixelgram.downloader',
  appName: 'PixelGram Downloader',
  webDir: 'android-web',
  server: { url: 'https://pixelgram-downloader.onrender.com', cleartext: false },
  android: { allowMixedContent: false },
};
export default config;
