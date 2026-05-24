/**
 * Theme definitions for FileFlow
 * Light and Dark themes with Agriculture Green branding
 */

export type AppTheme = {
  colors: {
    // Brand colors
    primary: string;
    primaryDark: string;
    primaryLight: string;
    
    // Backgrounds
    background: string;
    surface: string;
    surfaceElevated: string;
    
    // Text
    text: string;
    textSecondary: string;
    textTertiary: string;
    textInverse: string;
    
    // UI elements
    border: string;
    borderFocused: string;
    divider: string;
    
    // Status colors
    danger: string;
    dangerLight: string;
    success: string;
    successLight: string;
    warning: string;
    warningLight: string;
    info: string;
    infoLight: string;
    
    // Tab bar
    tabBar: string;
    tabBarBorder: string;
    tabBarIcon: string;
    tabBarIconActive: string;
    tabBarBubble: string;
    
    // File icons
    folderIcon: string;
    fileIcon: string;
    
    // Overlay
    overlay: string;
    
    // Input
    inputBackground: string;
    inputBorder: string;
    inputPlaceholder: string;
    
    // Card
    card: string;
    cardHover: string;
  };
  dark: boolean;
};

// Agriculture brand palette
const brandGreen = '#15803D';
const brandGreenDark = '#14532D';
const brandGreenLight = '#22C55E';
const harvestGold = '#CA8A04';

export const lightTheme: AppTheme = {
  colors: {
    // Brand
    primary: brandGreen,
    primaryDark: brandGreenDark,
    primaryLight: brandGreenLight,
    
    // Backgrounds
    background: '#F0FDF4',
    surface: '#FFFFFF',
    surfaceElevated: '#F8FFFA',
    
    // Text
    text: '#111827',
    textSecondary: '#374151',
    textTertiary: '#6B7280',
    textInverse: '#FFFFFF',
    
    // UI elements
    border: '#D6E7DC',
    borderFocused: brandGreen,
    divider: '#E5F0E8',
    
    // Status colors
    danger: '#DC3545',
    dangerLight: '#FDECEA',
    success: '#16A34A',
    successLight: '#DCFCE7',
    warning: harvestGold,
    warningLight: '#FEF3C7',
    info: '#0F766E',
    infoLight: '#CCFBF1',
    
    // Tab bar
    tabBar: '#0E1C14',
    tabBarBorder: '#203728',
    tabBarIcon: '#7B9A86',
    tabBarIconActive: brandGreenLight,
    tabBarBubble: brandGreen,
    
    // File icons
    folderIcon: brandGreen,
    fileIcon: '#666666',
    
    // Overlay
    overlay: 'rgba(0, 0, 0, 0.5)',
    
    // Input
    inputBackground: '#FFFFFF',
    inputBorder: '#D6E7DC',
    inputPlaceholder: '#6B7280',
    
    // Card
    card: '#FFFFFF',
    cardHover: '#F3FBF4',
  },
  dark: false,
};

export const darkTheme: AppTheme = {
  colors: {
    // Brand
    primary: brandGreenLight,
    primaryDark: brandGreen,
    primaryLight: '#4ADE80',
    
    // Backgrounds
    background: '#08130D',
    surface: '#101F17',
    surfaceElevated: '#162A1E',
    
    // Text
    text: '#ECFDF3',
    textSecondary: '#BCD5C3',
    textTertiary: '#86A895',
    textInverse: '#FFFFFF',
    
    // UI elements
    border: '#294334',
    borderFocused: brandGreenLight,
    divider: '#1A2F22',
    
    // Status colors
    danger: '#FF5252',
    dangerLight: '#3D1F1F',
    success: '#4ADE80',
    successLight: '#173B26',
    warning: '#FBBF24',
    warningLight: '#3A2D10',
    info: '#34D399',
    infoLight: '#15372D',
    
    // Tab bar
    tabBar: '#0D1A12',
    tabBarBorder: '#294334',
    tabBarIcon: '#7E9E8B',
    tabBarIconActive: brandGreenLight,
    tabBarBubble: brandGreenLight,
    
    // File icons
    folderIcon: brandGreenLight,
    fileIcon: '#BCD5C3',
    
    // Overlay
    overlay: 'rgba(0, 0, 0, 0.7)',
    
    // Input
    inputBackground: '#162A1E',
    inputBorder: '#2D4A39',
    inputPlaceholder: '#769585',
    
    // Card
    card: '#101F17',
    cardHover: '#1A2F22',
  },
  dark: true,
};
