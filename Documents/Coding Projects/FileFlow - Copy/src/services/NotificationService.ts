/**
 * Notification Service for FileFlow
 * Handles push notifications and local notification settings
 */

import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NotificationSettings } from '@/types/notification';

// Storage keys for notification settings
const NOTIFICATION_SETTINGS_KEY = '@fileflow_notification_settings';
const PUSH_TOKEN_KEY = '@fileflow_push_token';

// Default notification settings
export const defaultNotificationSettings: NotificationSettings = {
  enabled: true,
  fileUpdates: true,
  commentNotifications: true,
  weeklyDigest: false,
};

// Configure notification behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

class NotificationService {
  private expoPushToken: string | null = null;
  private notificationListener: Notifications.EventSubscription | null = null;
  private responseListener: Notifications.EventSubscription | null = null;

  /**
   * Initialize the notification service
   */
  async initialize(): Promise<void> {
    await this.registerForPushNotifications();
    this.setupNotificationListeners();
  }

  /**
   * Register for push notifications and get the token
   */
  async registerForPushNotifications(): Promise<string | null> {
    let token: string | null = null;

    // Check if we're on a physical device (required for push notifications)
    if (!Device.isDevice) {
      console.log('Push notifications require a physical device');
      return null;
    }

    // Check and request permissions
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('Push notification permission not granted');
      return null;
    }

    // Get the Expo push token
    try {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      
      if (projectId) {
        const pushToken = await Notifications.getExpoPushTokenAsync({
          projectId,
        });
        token = pushToken.data;
      } else {
        // For development without EAS
        const pushToken = await Notifications.getExpoPushTokenAsync();
        token = pushToken.data;
      }
      
      this.expoPushToken = token;
      await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
    } catch (error) {
      console.log('Error getting push token:', error);
    }

    // Set up Android notification channel
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#4285F4',
      });
    }

    return token;
  }

  /**
   * Set up notification listeners
   */
  private setupNotificationListeners(): void {
    // Listener for when a notification is received while app is foregrounded
    this.notificationListener = Notifications.addNotificationReceivedListener(notification => {
      console.log('Notification received:', notification);
    });

    // Listener for when user taps on a notification
    this.responseListener = Notifications.addNotificationResponseReceivedListener(response => {
      console.log('Notification tapped:', response);
    });
  }

  /**
   * Send a local notification for testing
   */
  async sendLocalNotification(
    title: string,
    body: string,
    data?: Record<string, unknown>
  ): Promise<void> {
    const settings = await this.getNotificationSettings();
    
    if (!settings.enabled) {
      console.log('Notifications are disabled');
      return;
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: data || {},
        sound: 'default',
      },
      trigger: null, // Send immediately
    });
  }

  /**
   * Get notification settings from storage
   */
  async getNotificationSettings(): Promise<NotificationSettings> {
    try {
      const settingsJson = await AsyncStorage.getItem(NOTIFICATION_SETTINGS_KEY);
      if (settingsJson) {
        return { ...defaultNotificationSettings, ...JSON.parse(settingsJson) };
      }
    } catch (error) {
      console.log('Error getting notification settings:', error);
    }
    return defaultNotificationSettings;
  }

  /**
   * Save notification settings to storage
   */
  async saveNotificationSettings(settings: NotificationSettings): Promise<void> {
    try {
      await AsyncStorage.setItem(NOTIFICATION_SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.log('Error saving notification settings:', error);
    }
  }

  /**
   * Check if notifications are enabled on the device
   */
  async checkNotificationPermission(): Promise<boolean> {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  }

  /**
   * Request notification permission
   */
  async requestNotificationPermission(): Promise<boolean> {
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  }

  /**
   * Get the current push token
   */
  getPushToken(): string | null {
    return this.expoPushToken;
  }

  /**
   * Clean up listeners
   */
  cleanup(): void {
    if (this.notificationListener) {
      this.notificationListener.remove();
    }
    if (this.responseListener) {
      this.responseListener.remove();
    }
  }
}

// Export a singleton instance
export const notificationService = new NotificationService();

// Export the class for testing
export default NotificationService;
