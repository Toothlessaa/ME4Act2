export interface LoadingSkeletonProps {
  count?: number;
  variant?: 'list' | 'drive-list' | 'drive-grid' | 'cards' | 'panel' | 'compact-list';
  style?: import('react-native').StyleProp<import('react-native').ViewStyle>;
}
