/**
 * Theme Provider for FileFlow
 * Manages light/dark theme with system-aware detection and manual override
 */

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { Platform, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppTheme, lightTheme, darkTheme } from './themes';
import type { ThemeProviderProps } from '@/types/ui/ThemeProviderProps';

export type ThemeMode = 'system' | 'light' | 'dark';

interface ThemeContextType {
  theme: AppTheme;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = '@fileflow_theme_mode';

export const ThemeProvider: React.FC<ThemeProviderProps> = ({ children }) => {
  const systemColorScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [isLoaded, setIsLoaded] = useState(false);

  // Load saved theme preference on mount
  useEffect(() => {
    const loadThemePreference = async () => {
      try {
        const savedMode = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (savedMode && (savedMode === 'system' || savedMode === 'light' || savedMode === 'dark')) {
          setModeState(savedMode as ThemeMode);
        }
      } catch (error) {
        console.warn('Failed to load theme preference:', error);
      } finally {
        setIsLoaded(true);
      }
    };
    loadThemePreference();
  }, []);

  // Save theme preference when it changes
  const setMode = useCallback(async (newMode: ThemeMode) => {
    setModeState(newMode);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, newMode);
    } catch (error) {
      console.warn('Failed to save theme preference:', error);
    }
  }, []);

  // Determine if dark mode is active
  const isDark = mode === 'dark' || (mode === 'system' && systemColorScheme === 'dark');

  // Get the appropriate theme
  const theme = isDark ? darkTheme : lightTheme;

  // Keep web CSS custom properties in sync with active theme
  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const documentRef = (globalThis as { document?: Document }).document;
    const rootStyle = documentRef?.documentElement?.style;
    if (!rootStyle?.setProperty) {
      return;
    }

    rootStyle.setProperty('--color-primary', theme.colors.primary);
    rootStyle.setProperty('--color-surface', theme.colors.surface);
    rootStyle.setProperty('--color-surface-raised', theme.colors.surfaceElevated);
    rootStyle.setProperty('--color-border', theme.colors.border);
    rootStyle.setProperty('--color-text-primary', theme.colors.text);
    rootStyle.setProperty('--color-text-muted', theme.colors.textSecondary);
    rootStyle.setProperty('--color-accent', theme.colors.primaryLight);
  }, [theme]);

  // Prevent accidental text highlighting across web workspace pages.
  // Keep text selection enabled in editable fields.
  useEffect(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const documentRef = (globalThis as { document?: Document }).document;
    if (!documentRef?.head) {
      return;
    }

    const styleElementId = 'fileflow-disable-text-selection';
    let styleElement = documentRef.getElementById(styleElementId) as HTMLStyleElement | null;

    if (!styleElement) {
      styleElement = documentRef.createElement('style');
      styleElement.id = styleElementId;
      documentRef.head.appendChild(styleElement);
    }

    styleElement.textContent = `
      html,
      body,
      #root {
        -webkit-user-select: none;
        user-select: none;
      }

      input,
      textarea,
      [contenteditable='true'],
      [data-fileflow-allow-select='true'] {
        -webkit-user-select: text;
        user-select: text;
      }
    `;
  }, []);

  // Don't render until we've loaded the preference
  if (!isLoaded) {
    return null;
  }

  return (
    <ThemeContext.Provider value={{ theme, mode, setMode, isDark }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

export default ThemeProvider;
