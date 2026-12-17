import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.foundrylift.app',
  appName: 'Foundry',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  ios: {
    contentInset: 'automatic',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_foundry',
      iconColor: '#EA580C',
      presentationOptions: ['badge', 'sound', 'banner', 'list'],
    },
  },
};

export default config;
