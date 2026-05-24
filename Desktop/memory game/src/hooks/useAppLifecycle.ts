import { useEffect } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useGameStore } from '../state/gameStore';

interface UseAppLifecycleOptions {
  pauseAudio: () => Promise<void>;
  resumeAudio: () => Promise<void>;
}

export const useAppLifecycle = ({ pauseAudio, resumeAudio }: UseAppLifecycleOptions) => {
  const pauseGame = useGameStore((state) => state.pauseGame);

  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        pauseGame();
        void pauseAudio();
      } else if (nextState === 'active') {
        void resumeAudio();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [pauseAudio, pauseGame, resumeAudio]);
};
