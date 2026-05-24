import type { NavigatorScreenParams } from '@react-navigation/native';
import type { Item } from '@/types/file';
import type { AuthStackParamList } from './AuthStackParamList';
import type { TabParamList } from './TabParamList';

export type RootStackParamList = {
  Splash: undefined;
  Auth: NavigatorScreenParams<AuthStackParamList>;
  Main: NavigatorScreenParams<TabParamList>;
  Profile: undefined;
  Settings: undefined;
  Notifications: undefined;
  StorageCleanup: undefined;
  Admin: undefined;
  AdminUserDetails: {
    userId: string;
  };
  FilePreview: { item: Item };
};
