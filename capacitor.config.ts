import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.caltodo.app',
  appName: '待办清单',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    adjustMarginsForEdgeToEdge: 'auto',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#0c0e13',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_notify',
      iconColor: '#10b981',
    },
  },
};

export default config;
