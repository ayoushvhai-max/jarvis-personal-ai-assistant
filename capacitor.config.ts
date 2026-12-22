// Cross-platform Capacitor configuration for Android (.apk / .aab) and iOS (.ipa)
const config = {
  appId: 'com.ayoushhasanratul.jarvis',
  appName: 'JARVIS',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    buildOptions: {
      releaseType: 'APK',
    },
  },
  ios: {
    contentInset: 'automatic',
  },
};

export default config;
