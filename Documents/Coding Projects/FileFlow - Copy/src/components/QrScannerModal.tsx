import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, type BarcodeScanningResult, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';

import { borderRadius, MODAL_BACKDROP_COLOR, MODAL_SURFACE_SHADOW, spacing, useTheme } from '../theme';

type QrScannerModalProps = {
  visible: boolean;
  isProcessing?: boolean;
  onClose: () => void;
  onScan: (rawValue: string) => void | Promise<void>;
};

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  visible,
  isProcessing = false,
  onClose,
  onScan,
}) => {
  const { theme } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [hasScanned, setHasScanned] = useState(false);
  const scanLockRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setHasScanned(false);
      scanLockRef.current = false;
    }
  }, [visible]);

  useEffect(() => {
    if (!visible || Platform.OS === 'web') {
      return;
    }

    if (!permission?.granted && permission?.canAskAgain !== false) {
      void requestPermission();
    }
  }, [permission?.canAskAgain, permission?.granted, requestPermission, visible]);

  const cameraUnavailableReason = useMemo(() => {
    if (Platform.OS === 'web') {
      return 'QR scanning is available on iOS and Android only.';
    }

    if (!permission) {
      return 'Checking camera permission...';
    }

    if (permission.granted) {
      return '';
    }

    if (permission.canAskAgain === false) {
      return 'Camera permission is blocked. Please enable it in your phone settings.';
    }

    return 'Camera permission is required to scan QR invites.';
  }, [permission]);

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (hasScanned || isProcessing || scanLockRef.current) {
        return;
      }

      const rawValue = result.data?.trim();
      if (!rawValue) {
        return;
      }

      // Barcode events can fire multiple times in the same frame; guard synchronously.
      scanLockRef.current = true;
      setHasScanned(true);
      void Promise.resolve(onScan(rawValue)).catch(() => {
        scanLockRef.current = false;
        setHasScanned(false);
      });
    },
    [hasScanned, isProcessing, onScan]
  );

  const canShowCamera = visible && Platform.OS !== 'web' && permission?.granted;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View style={[styles.sheet, { backgroundColor: theme.colors.surface }]}> 
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: theme.colors.text }]}>Scan Department QR</Text>
            <Pressable onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
            </Pressable>
          </View>

          <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>Point your camera at the department invite QR code.</Text>

          {canShowCamera ? (
            <View style={[styles.cameraShell, { borderColor: theme.colors.border }]}> 
              <CameraView
                style={styles.camera}
                facing="back"
                onBarcodeScanned={handleBarcodeScanned}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              />

              <View pointerEvents="none" style={styles.scanFrameWrapper}>
                <View style={[styles.scanFrame, { borderColor: theme.colors.primary }]} />
              </View>

              {isProcessing ? (
                <View style={styles.processingOverlay}>
                  <ActivityIndicator size="large" color="#FFFFFF" />
                  <Text style={styles.processingText}>Applying invite...</Text>
                </View>
              ) : null}
            </View>
          ) : (
            <View style={[styles.permissionCard, { borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceElevated }]}> 
              {!permission ? <ActivityIndicator size="small" color={theme.colors.primary} /> : null}
              <Text style={[styles.permissionText, { color: theme.colors.textSecondary }]}>{cameraUnavailableReason}</Text>

              {Platform.OS !== 'web' && permission && !permission.granted && permission.canAskAgain !== false ? (
                <Pressable onPress={() => void requestPermission()} style={[styles.permissionButton, { backgroundColor: theme.colors.primary }]}> 
                  <Text style={[styles.permissionButtonText, { color: theme.colors.textInverse }]}>Allow Camera</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: MODAL_BACKDROP_COLOR,
  },
  sheet: {
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    padding: spacing.lg,
    gap: spacing.md,
    ...MODAL_SURFACE_SHADOW,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeButton: {
    padding: spacing.xs,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13,
  },
  cameraShell: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    overflow: 'hidden',
    height: 340,
    position: 'relative',
  },
  camera: {
    flex: 1,
  },
  scanFrameWrapper: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    width: 220,
    height: 220,
    borderWidth: 3,
    borderRadius: borderRadius.lg,
    backgroundColor: 'transparent',
  },
  processingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  processingText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  permissionCard: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  permissionText: {
    textAlign: 'center',
    fontSize: 13,
  },
  permissionButton: {
    marginTop: spacing.sm,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  permissionButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
});

export default QrScannerModal;
