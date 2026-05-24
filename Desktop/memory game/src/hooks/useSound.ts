import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Audio, AVPlaybackStatus } from 'expo-av';
import { SoundEffect } from '../game/types';
import { useSettingsStore } from '../state/settingsStore';

const sources: Record<SoundEffect, number> = {
  flip: require('../assets/sounds/flip.wav'),
  match: require('../assets/sounds/match.wav'),
  wrong: require('../assets/sounds/wrong.wav'),
  win: require('../assets/sounds/win.wav'),
  music: require('../assets/sounds/music.wav'),
};

export const useSound = () => {
  const soundEnabled = useSettingsStore((state) => state.soundEnabled);
  const musicEnabled = useSettingsStore((state) => state.musicEnabled);
  const effectCache = useRef<Partial<Record<SoundEffect, Audio.Sound>>>({});

  useEffect(() => {
    void Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
    });

    const cache = effectCache.current;

    return () => {
      Object.values(cache).forEach((sound) => {
        void sound?.unloadAsync();
      });
    };
  }, []);

  const ensureLoaded = useCallback(async (effect: SoundEffect) => {
    const existing = effectCache.current[effect];
    if (existing) {
      return existing;
    }

    const { sound } = await Audio.Sound.createAsync(sources[effect], {
      isLooping: effect === 'music',
      volume: effect === 'music' ? 0.2 : 0.7,
    });
    effectCache.current[effect] = sound;
    return sound;
  }, []);

  const play = useCallback(async (effect: Exclude<SoundEffect, 'music'>) => {
    if (!soundEnabled) {
      return;
    }
    try {
      const sound = await ensureLoaded(effect);
      await sound.setPositionAsync(0);
      await sound.playAsync();
    } catch {
      return;
    }
  }, [ensureLoaded, soundEnabled]);

  const playMusic = useCallback(async () => {
    if (!musicEnabled) {
      return;
    }
    try {
      const sound = await ensureLoaded('music');
      const status = (await sound.getStatusAsync()) as AVPlaybackStatus;
      if (!status.isLoaded || status.isPlaying) {
        return;
      }
      await sound.playAsync();
    } catch {
      return;
    }
  }, [ensureLoaded, musicEnabled]);

  const pauseMusic = useCallback(async () => {
    const sound = effectCache.current.music;
    if (!sound) {
      return;
    }
    try {
      await sound.pauseAsync();
    } catch {
      return;
    }
  }, []);

  const pauseAll = useCallback(async () => {
    await pauseMusic();
  }, [pauseMusic]);

  const resumeMusicIfEnabled = useCallback(async () => {
    if (musicEnabled) {
      await playMusic();
    }
  }, [musicEnabled, playMusic]);

  return useMemo(
    () => ({ play, playMusic, pauseMusic, pauseAll, resumeMusicIfEnabled }),
    [pauseAll, pauseMusic, play, playMusic, resumeMusicIfEnabled],
  );
};
