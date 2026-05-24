import { Platform } from 'react-native';

import { shadow } from './tokens';

export const MODAL_BACKDROP_COLOR = 'rgba(8, 10, 14, 0.58)';

export const MODAL_SURFACE_SHADOW: Record<string, any> =
  Platform.OS === 'web'
    ? {
        shadowColor: 'transparent',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0,
        shadowRadius: 0,
        elevation: 0,
        boxShadow:
          '0 18px 48px color-mix(in srgb, var(--color-primary) 22%, transparent), 0 0 0 1px color-mix(in srgb, var(--color-primary) 18%, transparent)',
      }
    : shadow.xl;
