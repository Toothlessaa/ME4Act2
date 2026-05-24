/**
 * FileFlow - Google Drive-style File Manager
 * Main Application Entry Point
 */

import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';

// Providers
import { ThemeProvider, useTheme } from './src/theme';
import { AuthProvider } from './src/context/AuthContext';
import { ToastProvider } from './src/components/Toast';
import { QueryClientProvider } from './src/hooks/useQueryClient';

// Navigation
import AppNavigator from './src/navigation/AppNavigator';

// Services
import { notificationService } from './src/services/NotificationService';

// Status bar wrapper that uses theme
const ThemedStatusBar: React.FC = () => {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
};

// Main app component with providers
const AppContent: React.FC = () => {
  // Initialize notification service on app start
  useEffect(() => {
    const initNotifications = async () => {
      try {
        // Only attempt notification init on physical devices or with valid config
        await notificationService.initialize().catch(err => {
          console.warn('Notification init failed, continuing app load:', err);
        });
        console.log('Notification service init attempt finished');
      } catch (error) {
        console.error('Failed to initialize notifications:', error);
      }
    };

    initNotifications();

    // Cleanup on unmount
    return () => {
      notificationService.cleanup();
    };
  }, []);

  return (
    <ToastProvider>
      <ThemedStatusBar />
      <AppNavigator />
    </ToastProvider>
  );
};

export default function App() {
  return (
    <GestureHandlerRootView style={styles.container}>
      <SafeAreaProvider>
        <QueryClientProvider>
          <ThemeProvider>
            <AuthProvider>
              <AppContent />
            </AuthProvider>
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
