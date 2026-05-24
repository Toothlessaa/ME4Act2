# Memory Match Arena

Memory Match Arena is a polished mobile memory / match-the-pairs game built with Expo, React Native Views, and TypeScript.

## Features

- Animated card flips using React Native `Animated`
- 3 themes: Fruits, Animals, Programming
- 3 difficulties: Easy, Medium, Hard
- Score, timer, moves, combo streaks, and time bonus
- Persistent settings, onboarding state, and local high scores with AsyncStorage
- Sound effects with `expo-av`
- Haptic feedback with `expo-haptics`
- Auto-pause on app background
- Jest unit tests for core game logic

## Tech Stack

- Expo
- React Native
- TypeScript
- Zustand
- AsyncStorage
- expo-av
- expo-haptics

## Project Structure

```text
src/
  components/    Reusable UI pieces
  game/          Pure game logic and types
  hooks/         Audio, lifecycle, RAF loop, high-score sync
  screens/       App screens
  services/      AsyncStorage helpers
  state/         Zustand stores
  utils/         Constants, RNG, time formatting
__tests__/       Unit tests
assets/          Expo app icon/splash placeholders
```

## How to Run

### 1) Install dependencies

```bash
npm install
```

### 2) Start the Expo dev server

```bash
npm start
```

This opens the Expo bundler. From there you can:

- press `a` to run on Android
- press `i` to run on iOS Simulator (macOS only)
- scan the QR code with Expo Go on a phone

### Run directly on Android

```bash
npm run android
```

Requirements:

- Android Studio emulator, or
- Expo Go on a physical Android phone

### Run on iPhone / iOS Simulator

```bash
npm run ios
```

Requirements:

- macOS with Xcode for Simulator, or
- Expo Go on a physical iPhone

If you are on Windows, you cannot run the iOS Simulator locally. Use Expo Go on a real iPhone instead.

## Testing

```bash
npm test
```

## Linting and Formatting

```bash
npm run lint
npm run format
npm run format:check
```

## Build APK with EAS

### One-time setup

```bash
npm install -g eas-cli
eas login
eas build:configure
```

### Build an Android APK

```bash
eas build -p android --profile preview
```

The `preview` profile in `eas.json` is configured to generate an APK.

## Important Files

- `App.tsx` - app shell and screen routing
- `src/game/engine.ts` - core gameplay flow
- `src/game/cards.ts` - deck generation and matching helpers
- `src/game/scoring.ts` - scoring and bonus rules
- `src/state/gameStore.ts` - active game state
- `src/state/settingsStore.ts` - settings and local score state

## Manual Assets To Replace Later

- `assets/icon.png`
- `assets/adaptive-icon.png`
- `assets/splash-icon.png`
- `assets/favicon.png`
- `src/assets/sounds/flip.wav`
- `src/assets/sounds/match.wav`
- `src/assets/sounds/wrong.wav`
- `src/assets/sounds/win.wav`
- `src/assets/sounds/music.wav`

## Notes

- The included sound files are lightweight placeholders so the app runs immediately.
- The app is portrait-only.
- High scores are stored locally on-device.
