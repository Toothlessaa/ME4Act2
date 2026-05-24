/**
 * Login Screen for FileFlow
 * With animations, Google Sign-In, and Sign Up link
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Animated,
  Easing,
  ScrollView,
} from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTheme, spacing, borderRadius, shadow } from '../theme';
import { useAuth } from '../context/AuthContext';
import { AuthAmbientBackground, AuthHeroPanel } from '@/components/auth/AuthScene';
import type { AuthStackParamList } from '@/types/navigation';

// Google icon component
const GoogleIcon: React.FC = () => (
  <Svg width={20} height={20} viewBox="0 0 24 24">
    <Path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <Path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <Path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <Path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </Svg>
);

export const LoginScreen: React.FC = () => {
  const { theme } = useTheme();
  const { signIn, signInWithGoogle } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  // Animation values
  const titleOpacity = useRef(new Animated.Value(0)).current;
  const titleTranslate = useRef(new Animated.Value(30)).current;
  const formOpacity = useRef(new Animated.Value(0)).current;
  const formTranslate = useRef(new Animated.Value(50)).current;
  const buttonScale = useRef(new Animated.Value(0.8)).current;

  useEffect(() => {
    // Entrance animation sequence
    Animated.sequence([
      Animated.parallel([
        Animated.timing(titleOpacity, {
          toValue: 1,
          duration: 400,
          useNativeDriver: true,
        }),
        Animated.spring(titleTranslate, {
          toValue: 0,
          tension: 50,
          friction: 8,
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(formOpacity, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.spring(formTranslate, {
          toValue: 0,
          tension: 40,
          friction: 8,
          useNativeDriver: true,
        }),
        Animated.spring(buttonScale, {
          toValue: 1,
          tension: 50,
          friction: 7,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, []);

  // Email validation - must be a valid email format like user@domain.com
  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  // Password validation - must be at least 8 characters with at least one number
  const validatePassword = (password: string): boolean => {
    const hasMinLength = password.length >= 8;
    const hasNumber = /\d/.test(password);
    return hasMinLength && hasNumber;
  };

  const handleSignIn = async () => {
    if (!email.trim()) {
      setError('Please enter your email');
      return;
    }
    if (!validateEmail(email.trim())) {
      setError('Please enter a valid email address (e.g., user@gmail.com)');
      return;
    }
    if (!password) {
      setError('Please enter your password');
      return;
    }
    if (!validatePassword(password)) {
      setError('Password must be at least 8 characters with at least one number');
      return;
    }

    setIsLoading(true);
    setError('');

    // Button press animation
    Animated.sequence([
      Animated.timing(buttonScale, {
        toValue: 0.95,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.spring(buttonScale, {
        toValue: 1,
        tension: 100,
        friction: 5,
        useNativeDriver: true,
      }),
    ]).start();

    try {
      await signIn(email, password);
    } catch (err: any) {
      setError(err?.message || 'Sign in failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setError('');

    try {
      await signInWithGoogle();
    } catch (err) {
      setError('Google sign in failed.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const navigateToSignUp = () => {
    navigation.navigate('SignUp');
  };

  const navigateToForgotPassword = () => {
    const normalizedEmail = email.trim();
    navigation.navigate('ForgotPassword', normalizedEmail ? { email: normalizedEmail } : undefined);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      {/* Floating particles background */}
      <AuthAmbientBackground />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>
          <Animated.View
            style={[
              styles.heroCard,
              {
                backgroundColor: theme.dark ? 'rgba(16,31,23,0.72)' : 'rgba(255,255,255,0.52)',
                borderColor: theme.dark ? theme.colors.border : 'rgba(255,255,255,0.72)',
                opacity: titleOpacity,
                transform: [{ translateY: titleTranslate }],
              },
            ]}
          >
            <AuthHeroPanel
              eyebrow="Trusted Workspace"
              title="Secure file access for every team"
              subtitle="Sign in to manage documents and files in one calm workspace."
            />
          </Animated.View>

          {/* Form with animation */}
          <Animated.View
            style={[
              styles.form,
              {
                backgroundColor: theme.dark ? theme.colors.surface + 'F5' : 'rgba(255,255,255,0.96)',
                borderColor: theme.dark ? theme.colors.border : 'rgba(255,255,255,0.92)',
                opacity: formOpacity,
                transform: [{ translateY: formTranslate }],
              },
            ]}
          >
            <Text style={[styles.formTitle, { color: theme.colors.text }]}>
              Welcome Back
            </Text>

            {/* Google Sign In */}
            <Pressable
              onPress={handleGoogleSignIn}
              disabled={isGoogleLoading}
              style={({ pressed }) => [
                styles.googleButton,
                {
                  backgroundColor: theme.colors.inputBackground,
                  borderColor: theme.colors.inputBorder,
                },
                pressed && { opacity: 0.84, transform: [{ translateY: 1 }] },
              ]}
            >
              {isGoogleLoading ? (
                <ActivityIndicator size="small" color={theme.colors.text} />
              ) : (
                <>
                  <GoogleIcon />
                  <Text style={[styles.googleButtonText, { color: theme.colors.text }]}>
                    Continue with Google
                  </Text>
                </>
              )}
            </Pressable>

            {/* Divider */}
            <View style={styles.divider}>
              <View style={[styles.dividerLine, { backgroundColor: theme.colors.border }]} />
              <Text style={[styles.dividerText, { color: theme.colors.textTertiary }]}>
                or
              </Text>
              <View style={[styles.dividerLine, { backgroundColor: theme.colors.border }]} />
            </View>

            {error ? (
              <View style={[styles.errorContainer, { backgroundColor: theme.colors.dangerLight }]}>
                <Svg width={16} height={16} viewBox="0 0 24 24" fill={theme.colors.danger}>
                  <Path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
                </Svg>
                <Text style={[styles.errorText, { color: theme.colors.danger }]}>
                  {error}
                </Text>
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
                Email
              </Text>
              <View
                style={[
                  styles.inputContainer,
                  {
                    backgroundColor: theme.colors.inputBackground,
                    borderColor: theme.colors.inputBorder,
                  },
                ]}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
                  <Path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                  <Path d="M22 6l-10 7L2 6" />
                </Svg>
                <TextInput
                  style={[styles.input, { color: theme.colors.text }]}
                  placeholder="Enter your email"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                />
              </View>
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.colors.textSecondary }]}>
                Password
              </Text>
              <View
                style={[
                  styles.inputContainer,
                  {
                    backgroundColor: theme.colors.inputBackground,
                    borderColor: theme.colors.inputBorder,
                  },
                ]}
              >
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
                  <Path d="M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2z" />
                  <Path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </Svg>
                <TextInput
                  style={[styles.input, { color: theme.colors.text }]}
                  placeholder="Enter your password"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                />
                <Pressable onPress={() => setShowPassword(!showPassword)}>
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textTertiary} strokeWidth={2}>
                    {showPassword ? (
                      <>
                        <Path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                        <Path d="M1 1l22 22" />
                      </>
                    ) : (
                      <>
                        <Path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                        <Circle cx="12" cy="12" r="3" />
                      </>
                    )}
                  </Svg>
                </Pressable>
              </View>
            </View>

            <View style={styles.forgotPasswordRow}>
              <Pressable
                onPress={navigateToForgotPassword}
                style={({ pressed }) => [pressed && { opacity: 0.8 }]}
              >
                <Text style={[styles.forgotPasswordText, { color: theme.colors.primary }]}>Forgot Password?</Text>
              </Pressable>
            </View>

            <Animated.View style={{ transform: [{ scale: buttonScale }] }}>
              <Pressable
                onPress={handleSignIn}
                disabled={isLoading}
                style={({ pressed, hovered }: any) => [
                  styles.signInButton,
                  { backgroundColor: theme.colors.primary },
                  hovered && { transform: [{ translateY: -2 }], ...shadow.lg },
                  pressed && { opacity: 0.92, transform: [{ translateY: 0 }] },
                  isLoading && { opacity: 0.7 },
                ]}
              >
                {isLoading ? (
                  <ActivityIndicator color={theme.colors.textInverse} />
                ) : (
                  <View style={styles.buttonContent}>
                    <Text style={[styles.signInButtonText, { color: theme.colors.textInverse }]}>
                      Log In
                    </Text>
                    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={theme.colors.textInverse} strokeWidth={2}>
                      <Path d="M5 12h14M12 5l7 7-7 7" />
                    </Svg>
                  </View>
                )}
              </Pressable>
            </Animated.View>

            {/* Sign Up Link */}
            <View style={styles.signUpLink}>
              <Text style={[styles.signUpText, { color: theme.colors.textSecondary }]}>
                Don't have an account?{' '}
              </Text>
              <Pressable onPress={navigateToSignUp}>
                <Text style={[styles.signUpLinkText, { color: theme.colors.primary }]}>
                  Sign Up
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.hint, { color: theme.colors.textTertiary }]}> 
              FileFlow your files, anywhere. Sign in to access your documents, photos, and more across all your devices with ease and security.
            </Text>
          </Animated.View>

          <Animated.View style={{ opacity: formOpacity }}>
            <Text style={[styles.footer, { color: theme.colors.textTertiary }]}> 
              Powered by FileFlow Cloud
            </Text>
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingVertical: spacing.xs,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xs,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  heroCard: {
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
    marginBottom: 4,
    ...shadow.md,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(18px)' as any,
      },
    }),
  },
  form: {
    padding: spacing.lg,
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    ...shadow.lg,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(10px)' as any,
      },
    }),
  },
  formTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  googleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
    gap: spacing.xs,
    ...shadow.sm,
  },
  googleButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    paddingHorizontal: spacing.md,
    fontSize: 13,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: borderRadius.md,
    marginBottom: spacing.lg,
  },
  errorText: {
    marginLeft: spacing.sm,
    fontSize: 14,
    flex: 1,
  },
  inputGroup: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    height: 44,
    borderRadius: borderRadius.lg,
    borderWidth: 1.5,
  },
  input: {
    flex: 1,
    fontSize: 16,
    marginLeft: spacing.sm,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  signInButton: {
    height: 48,
    borderRadius: borderRadius.lg,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.md,
    ...shadow.md,
  },
  forgotPasswordRow: {
    marginTop: spacing.xxs,
    alignItems: 'flex-end',
  },
  forgotPasswordText: {
    fontSize: 13,
    fontWeight: '600',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  signInButtonText: {
    fontSize: 17,
    fontWeight: '700',
  },
  signUpLink: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.md,
  },
  signUpText: {
    fontSize: 15,
  },
  signUpLinkText: {
    fontSize: 15,
    fontWeight: '700',
  },
  hint: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing.sm,
    display: 'none',
  },
  footer: {
    textAlign: 'center',
    marginTop: spacing.md,
    fontSize: 12,
    display: 'none',
  },
});

export default LoginScreen;
