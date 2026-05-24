import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { useTheme, borderRadius, shadow, spacing } from '../theme';
import { useAuth } from '../context/AuthContext';
import { isStrongPassword } from '../services/AuthSecurity';
import type { AuthStackParamList } from '@/types/navigation';

const validateEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

const parseResetParamsFromLocation = (): { token: string; email: string; isRecoveryFlow: boolean } => {
  if (Platform.OS !== 'web') {
    return { token: '', email: '', isRecoveryFlow: false };
  }

  const webWindow = globalThis as {
    location?: {
      search?: string;
      hash?: string;
    };
  };

  const search = webWindow.location?.search || '';
  const searchParams = new URLSearchParams(search);

  const queryToken = (searchParams.get('resetToken') || searchParams.get('token_hash') || '').trim();
  const queryEmail = (searchParams.get('email') || '').trim().toLowerCase();

  const hashValue = webWindow.location?.hash || '';
  const hashWithoutPrefix = hashValue.startsWith('#') ? hashValue.slice(1) : hashValue;
  const hashQuery = hashWithoutPrefix.includes('?')
    ? hashWithoutPrefix.slice(hashWithoutPrefix.indexOf('?') + 1)
    : hashWithoutPrefix;
  const hashParams = new URLSearchParams(hashQuery);

  const hashType = (hashParams.get('type') || '').trim().toLowerCase();
  const hashToken = (
    hashParams.get('token_hash') || hashParams.get('access_token') || hashParams.get('resetToken') || ''
  ).trim();
  const hashEmail = (hashParams.get('email') || '').trim().toLowerCase();

  const token = queryToken || hashToken;
  const email = queryEmail || hashEmail;
  const isRecoveryFlow = hashType === 'recovery';

  return { token, email, isRecoveryFlow };
};

export const ForgotPasswordScreen: React.FC = () => {
  const { theme } = useTheme();
  const { requestPasswordReset, resetPassword } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const route = useRoute<RouteProp<AuthStackParamList, 'ForgotPassword'>>();

  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [issuedToken, setIssuedToken] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isRequesting, setIsRequesting] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isResetStepVisible, setIsResetStepVisible] = useState(false);
  const [isRecoveryResetFlow, setIsRecoveryResetFlow] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isResetComplete, setIsResetComplete] = useState(false);

  const handleGoToSignIn = useCallback(() => {
    navigation.navigate('Login');
  }, [navigation]);

  const handleCloseTab = useCallback(() => {
    if (Platform.OS !== 'web') {
      return;
    }

    const webWindow = globalThis as {
      close?: () => void;
    };

    try {
      webWindow.close?.();
    } catch {
      // Ignore close errors and show fallback hint below.
    }

    setInfo('Password reset is done. You can close this tab and continue signing in.');
  }, []);

  useEffect(() => {
    const suggestedEmail = route.params?.email?.trim();
    if (suggestedEmail) {
      setEmail(suggestedEmail);
    }
  }, [route.params?.email]);

  useEffect(() => {
    const suggestedToken = route.params?.resetToken?.trim();
    if (!suggestedToken) {
      return;
    }

    setToken(suggestedToken);
    setIsResetStepVisible(true);
    setIsRecoveryResetFlow(true);
    setInfo('Reset link opened. Enter your new password below.');
    setError('');
  }, [route.params?.resetToken]);

  useEffect(() => {
    const { token: queryToken, email: queryEmail, isRecoveryFlow } = parseResetParamsFromLocation();

    if (queryEmail) {
      setEmail((current) => current || queryEmail);
    }

    if (queryToken || isRecoveryFlow) {
      if (queryToken) {
        setToken(queryToken);
      }
      setIsRecoveryResetFlow(isRecoveryFlow);
      setIsResetStepVisible(true);
      setInfo('Reset link opened. Enter your new password below.');
      setError('');
    }
  }, []);

  useEffect(() => {
    if (!isResetComplete) {
      return;
    }

    Alert.alert(
      'Password reset successful',
      'Your password has been updated. You can close this tab and sign in with your new password.',
      [
        {
          text: 'Go to Sign In',
          onPress: handleGoToSignIn,
        },
        ...(Platform.OS === 'web'
          ? [
              {
                text: 'Close Tab',
                onPress: handleCloseTab,
              },
            ]
          : []),
      ]
    );
  }, [handleCloseTab, handleGoToSignIn, isResetComplete]);

  const handleSendResetLink = async () => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setError('Please enter your email address.');
      return;
    }

    if (!validateEmail(normalizedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setIsRequesting(true);
    setError('');
    setInfo('');

    try {
      const result = await requestPasswordReset(normalizedEmail);
      setInfo(result.message);
      setIsResetStepVisible(true);

      if (result.resetToken) {
        setIssuedToken(result.resetToken);
        setToken(result.resetToken);
      }
    } catch (requestError: any) {
      setError(requestError?.message || 'Unable to request password reset. Please try again.');
    } finally {
      setIsRequesting(false);
    }
  };

  const handleResetPassword = async () => {
    const normalizedToken = token.trim();

    if (!normalizedToken && !isRecoveryResetFlow) {
      setError('Please enter the reset token.');
      return;
    }

    if (!newPassword) {
      setError('Please enter your new password.');
      return;
    }

    if (!isStrongPassword(newPassword)) {
      setError('Password must be at least 8 characters with at least one number.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsResetting(true);
    setError('');

    try {
      await resetPassword(normalizedToken, newPassword);
      setInfo('Password reset successful. You can now sign in with your new password.');
      setIsResetComplete(true);
      setIssuedToken('');
      setNewPassword('');
      setConfirmPassword('');
      setIsRecoveryResetFlow(false);

      if (Platform.OS === 'web') {
        const webWindow = globalThis as {
          location?: { pathname?: string; search?: string };
          history?: { replaceState?: (data: unknown, title: string, url?: string) => void };
        };

        const pathname = webWindow.location?.pathname || '/';
        const search = webWindow.location?.search || '';
        webWindow.history?.replaceState?.({}, '', `${pathname}${search}`);
      }
    } catch (resetError: any) {
      setError(resetError?.message || 'Unable to reset password. Please try again.');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.container, { backgroundColor: theme.colors.background }]}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.content}>
          <Pressable
            onPress={() => navigation.navigate('Login')}
            style={({ pressed }) => [styles.backButton, pressed && { opacity: 0.75 }]}
          >
            <Ionicons name="arrow-back" size={16} color={theme.colors.textSecondary} />
            <Text style={[styles.backButtonText, { color: theme.colors.textSecondary }]}>Back to Sign In</Text>
          </Pressable>

          <View style={[styles.card, { backgroundColor: theme.colors.surface }]}> 
            <Text style={[styles.title, { color: theme.colors.text }]}>Forgot Password</Text>
            <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}> 
              Request a reset link, then set a new password.
            </Text>

            {error ? (
              <View style={[styles.messageBox, { backgroundColor: theme.colors.dangerLight }]}> 
                <Text style={[styles.messageText, { color: theme.colors.danger }]}>{error}</Text>
              </View>
            ) : null}

            {info ? (
              <View style={[styles.messageBox, { backgroundColor: theme.colors.successLight }]}> 
                <Text style={[styles.messageText, { color: theme.colors.success }]}>{info}</Text>
              </View>
            ) : null}

            <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="Enter your email"
              placeholderTextColor={theme.colors.inputPlaceholder}
              style={[
                styles.input,
                {
                  color: theme.colors.text,
                  backgroundColor: theme.colors.inputBackground,
                  borderColor: theme.colors.inputBorder,
                },
              ]}
            />

            <Pressable
              onPress={handleSendResetLink}
              disabled={isRequesting || isResetComplete}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: theme.colors.primary },
                (isRequesting || isResetComplete) && { opacity: 0.6 },
                pressed && { opacity: 0.86 },
              ]}
            >
              {isRequesting ? (
                <ActivityIndicator size="small" color={theme.colors.textInverse} />
              ) : (
                <Text style={[styles.primaryButtonText, { color: theme.colors.textInverse }]}>Send Reset Link</Text>
              )}
            </Pressable>

            {isResetStepVisible ? (
              <View style={[styles.resetSection, { borderTopColor: theme.colors.divider }]}> 
                {issuedToken ? (
                  <View style={[styles.tokenPreview, { backgroundColor: theme.colors.surfaceElevated }]}> 
                    <Text style={[styles.tokenPreviewLabel, { color: theme.colors.textSecondary }]}>Demo reset token</Text>
                    <Text style={[styles.tokenPreviewValue, { color: theme.colors.text }]}>{issuedToken}</Text>
                  </View>
                ) : (
                  <Text style={[styles.emailHintText, { color: theme.colors.textSecondary }]}> 
                    {isRecoveryResetFlow
                      ? 'Recovery session detected from your email link. Set your new password below.'
                      : 'Check your email inbox for the reset link, or paste your reset token below if your setup uses token codes.'}
                  </Text>
                )}

                {!isRecoveryResetFlow ? (
                  <>
                    <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Reset token</Text>
                    <TextInput
                      value={token}
                      onChangeText={setToken}
                      autoCapitalize="none"
                      placeholder="Paste reset token"
                      placeholderTextColor={theme.colors.inputPlaceholder}
                      style={[
                        styles.input,
                        {
                          color: theme.colors.text,
                          backgroundColor: theme.colors.inputBackground,
                          borderColor: theme.colors.inputBorder,
                        },
                      ]}
                    />
                  </>
                ) : null}

                <Text style={[styles.label, { color: theme.colors.textSecondary }]}>New password</Text>
                <TextInput
                  value={newPassword}
                  onChangeText={setNewPassword}
                  autoCapitalize="none"
                  secureTextEntry={!showPassword}
                  placeholder="Enter new password"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  style={[
                    styles.input,
                    {
                      color: theme.colors.text,
                      backgroundColor: theme.colors.inputBackground,
                      borderColor: theme.colors.inputBorder,
                    },
                  ]}
                />

                <Text style={[styles.label, { color: theme.colors.textSecondary }]}>Confirm new password</Text>
                <TextInput
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  autoCapitalize="none"
                  secureTextEntry={!showPassword}
                  placeholder="Re-enter new password"
                  placeholderTextColor={theme.colors.inputPlaceholder}
                  style={[
                    styles.input,
                    {
                      color: theme.colors.text,
                      backgroundColor: theme.colors.inputBackground,
                      borderColor: theme.colors.inputBorder,
                    },
                  ]}
                />

                <Pressable
                  onPress={() => setShowPassword((previous) => !previous)}
                  style={({ pressed }) => [styles.toggleWrap, pressed && { opacity: 0.8 }]}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={16}
                    color={theme.colors.textSecondary}
                  />
                  <Text style={[styles.toggleText, { color: theme.colors.textSecondary }]}> 
                    {showPassword ? 'Hide passwords' : 'Show passwords'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleResetPassword}
                  disabled={isResetting || isResetComplete}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    { backgroundColor: theme.colors.primary },
                    (isResetting || isResetComplete) && { opacity: 0.6 },
                    pressed && { opacity: 0.86 },
                  ]}
                >
                  {isResetting ? (
                    <ActivityIndicator size="small" color={theme.colors.textInverse} />
                  ) : (
                    <Text style={[styles.primaryButtonText, { color: theme.colors.textInverse }]}>Reset Password</Text>
                  )}
                </Pressable>

                {isResetComplete ? (
                  <View style={styles.successActionRow}>
                    <Pressable
                      onPress={handleGoToSignIn}
                      style={({ pressed }) => [
                        styles.successActionButton,
                        {
                          borderColor: theme.colors.inputBorder,
                          backgroundColor: theme.colors.surfaceElevated,
                        },
                        pressed && { opacity: 0.82 },
                      ]}
                    >
                      <Text style={[styles.successActionText, { color: theme.colors.text }]}>Go to Sign In</Text>
                    </Pressable>

                    {Platform.OS === 'web' ? (
                      <Pressable
                        onPress={handleCloseTab}
                        style={({ pressed }) => [
                          styles.successActionButton,
                          {
                            borderColor: theme.colors.inputBorder,
                            backgroundColor: theme.colors.surfaceElevated,
                          },
                          pressed && { opacity: 0.82 },
                        ]}
                      >
                        <Text style={[styles.successActionText, { color: theme.colors.text }]}>Close Tab</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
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
    justifyContent: 'center',
    padding: spacing.xl,
  },
  content: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  backButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  backButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    borderRadius: borderRadius.xl,
    padding: spacing.xl,
    ...shadow.lg,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
  },
  subtitle: {
    marginTop: spacing.xs,
    fontSize: 14,
    lineHeight: 20,
  },
  messageBox: {
    marginTop: spacing.md,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  messageText: {
    fontSize: 13,
    lineHeight: 18,
  },
  label: {
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    minHeight: 48,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    ...Platform.select({
      web: {
        outlineStyle: 'none' as any,
      },
    }),
  },
  primaryButton: {
    marginTop: spacing.md,
    minHeight: 48,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.md,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  resetSection: {
    marginTop: spacing.lg,
    borderTopWidth: 1,
    paddingTop: spacing.md,
  },
  tokenPreview: {
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  tokenPreviewLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  tokenPreviewValue: {
    marginTop: spacing.xs,
    fontSize: 12,
    fontWeight: '700',
  },
  emailHintText: {
    fontSize: 12,
    lineHeight: 18,
  },
  toggleWrap: {
    marginTop: spacing.sm,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  toggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  successActionRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    gap: spacing.sm,
  },
  successActionButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer' as any,
      },
    }),
  },
  successActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
});

export default ForgotPasswordScreen;
