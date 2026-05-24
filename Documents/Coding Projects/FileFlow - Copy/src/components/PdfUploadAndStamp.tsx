import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View, Text } from 'react-native';
import axios from 'axios';
import { getPdfSigningApiBaseUrl } from '../services/PdfSigningClient';

type SignatureStatusResponse = {
  hasSignature: boolean;
  signatureKey: string | null;
  signatureUrl: string | null;
};

interface PdfUploadAndStampProps {
  apiBaseUrl?: string;
  authToken?: string | null;
}

const DEFAULT_API_BASE = getPdfSigningApiBaseUrl();

function parseFileName(contentDispositionHeader?: string): string {
  if (!contentDispositionHeader) {
    return 'processed.pdf';
  }

  const filenameMatch = /filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i.exec(
    contentDispositionHeader
  );

  const encoded = filenameMatch?.[1] || filenameMatch?.[2];
  if (!encoded) {
    return 'processed.pdf';
  }

  return decodeURIComponent(encoded);
}

function saveBlobAsFile(blob: any, fileName: string): void {
  if (Platform.OS !== 'web') return;
  
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(blobUrl);
}

async function extractApiError(error: unknown): Promise<string> {
  if (!axios.isAxiosError(error)) {
    return error instanceof Error ? error.message : 'Unexpected error';
  }

  const responseData = error.response?.data;
  if (Platform.OS === 'web' && responseData instanceof Blob) {
    const responseText = await responseData.text();
    try {
      const parsed = JSON.parse(responseText) as { message?: string };
      return parsed.message || responseText || error.message;
    } catch {
      return responseText || error.message;
    }
  }

  if (responseData && typeof responseData === 'object' && 'message' in responseData) {
    return String((responseData as { message: unknown }).message);
  }

  return error.message;
}

export const PdfUploadAndStamp: React.FC<PdfUploadAndStampProps> = ({
  apiBaseUrl = DEFAULT_API_BASE,
  authToken = null,
}) => {
  const [pdfFile, setPdfFile] = useState<any | null>(null);
  const [signatureFile, setSignatureFile] = useState<any | null>(null);
  const [shouldStamp, setShouldStamp] = useState(true);
  const [stampPositionX, setStampPositionX] = useState(1);
  const [stampPositionY, setStampPositionY] = useState(1);
  const [stampScale, setStampScale] = useState(1);

  const [hasSignature, setHasSignature] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null);

  const [isCheckingSignature, setIsCheckingSignature] = useState(false);
  const [isRegisteringSignature, setIsRegisteringSignature] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const hasBearerToken = Boolean(authToken?.trim());

  const headers = useMemo(() => {
    const resolvedHeaders: Record<string, string> = {};

    if (authToken?.trim()) {
      resolvedHeaders.Authorization = `Bearer ${authToken.trim()}`;
    }

    return resolvedHeaders;
  }, [authToken]);

  const canUpload = Boolean(pdfFile) && hasBearerToken;

  const loadSignatureStatus = async (): Promise<void> => {
    if (!hasBearerToken) {
      setHasSignature(false);
      setSignatureUrl(null);
      return;
    }

    setIsCheckingSignature(true);
    try {
      const response = await axios.get<SignatureStatusResponse>(`${apiBaseUrl}/api/signatures/me`, {
        headers,
      });
      setHasSignature(response.data.hasSignature);
      setSignatureUrl(response.data.signatureUrl);
    } catch (error) {
      setErrorMessage(await extractApiError(error));
      setHasSignature(false);
      setSignatureUrl(null);
    } finally {
      setIsCheckingSignature(false);
    }
  };

  useEffect(() => {
    void loadSignatureStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiBaseUrl]);

  const registerSignature = async (): Promise<void> => {
    setErrorMessage(null);
    setStatusMessage(null);

    if (!signatureFile) {
      setErrorMessage('Select a PNG signature first.');
      return;
    }

    if (!hasBearerToken) {
      setErrorMessage('Sign in first so the API can use your bearer token.');
      return;
    }

    const formData = new FormData();
    formData.append('signature', signatureFile);

    setIsRegisteringSignature(true);
    try {
      await axios.post(`${apiBaseUrl}/api/signatures/register`, formData, {
        headers,
      });
      setStatusMessage('Signature registered. You can now stamp PDFs.');
      setSignatureFile(null);
      await loadSignatureStatus();
    } catch (error) {
      setErrorMessage(await extractApiError(error));
    } finally {
      setIsRegisteringSignature(false);
    }
  };

  const processPdf = async (event: any): Promise<void> => {
    if (Platform.OS === 'web') event.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setUploadProgress(0);

    if (!pdfFile) {
      setErrorMessage('Select a PDF file first.');
      return;
    }

    if (!hasBearerToken) {
      setErrorMessage('Sign in first so the API can use your bearer token.');
      return;
    }

    if (shouldStamp && !hasSignature) {
      setErrorMessage('No signature registered. Register a signature before stamping.');
      return;
    }

    const formData = new FormData();
    formData.append('pdf', pdfFile);
    formData.append('shouldStamp', String(shouldStamp));
    if (shouldStamp) {
      formData.append('stampPositionX', stampPositionX.toFixed(4));
      formData.append('stampPositionY', stampPositionY.toFixed(4));
      formData.append('stampScale', stampScale.toFixed(2));
    }

    setIsUploading(true);

    try {
      const response = await axios.post(`${apiBaseUrl}/api/pdfs/process`, formData, {
        headers,
        responseType: Platform.OS === 'web' ? 'blob' : 'json',
        onUploadProgress: (uploadEvent) => {
          if (!uploadEvent.total) {
            return;
          }
          const pct = Math.round((uploadEvent.loaded / uploadEvent.total) * 100);
          setUploadProgress(pct);
        },
      });

      if (Platform.OS === 'web') {
        const outputFileName = parseFileName(response.headers['content-disposition']);
        const storedFileName = response.headers['x-stored-file-name'];
        const stampedFlag = String(response.headers['x-stamped'] || 'false') === 'true';

        saveBlobAsFile(response.data, outputFileName);
        setStatusMessage(
          `Done. ${stampedFlag ? 'Stamped' : 'Unstamped'} PDF downloaded` +
            (storedFileName ? ` and stored as ${storedFileName}.` : '.')
        );
      } else {
        setStatusMessage('PDF processed successfully.');
      }
    } catch (error) {
      setErrorMessage(await extractApiError(error));
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  if (Platform.OS !== 'web') {
    return (
      <View style={{ padding: 20, alignItems: 'center' }}>
        <Text style={{ fontSize: 16, textAlign: 'center' }}>
          PDF Signing features are currently available on Web only.
        </Text>
      </View>
    );
  }

  return (
    <div style={{ maxWidth: 760, margin: '24px auto', padding: 16, border: '1px solid #d0d7de', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>PDF Upload + Optional Signature Stamp</h2>

      <section style={{ marginBottom: 16, padding: 12, border: '1px solid #e5e7eb', borderRadius: 10 }}>
        <h3 style={{ marginTop: 0 }}>1) Register signature image (PNG)</h3>
        <div style={{ marginBottom: 8, color: hasBearerToken ? '#166534' : '#92400e' }}>
          {hasBearerToken ? 'Authenticated via bearer token' : 'Sign in to use PDF signing.'}
        </div>
        <input
          type="file"
          accept="image/png"
          onChange={(event) => setSignatureFile(event.target.files?.[0] || null)}
        />
        <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
          <button type="button" onClick={() => void registerSignature()} disabled={isRegisteringSignature || !signatureFile}>
            {isRegisteringSignature ? 'Registering...' : 'Register Signature'}
          </button>
          <span>
            {isCheckingSignature
              ? 'Checking signature status...'
              : hasSignature
                ? 'Signature registered'
                : 'No signature registered'}
          </span>
        </div>
        {signatureUrl ? (
          <div style={{ marginTop: 8 }}>
            Stored signature: <a href={`${apiBaseUrl}${signatureUrl}`} target="_blank" rel="noreferrer">view</a>
          </div>
        ) : null}
      </section>

      <form onSubmit={(event) => void processPdf(event)}>
        <section style={{ marginBottom: 12, padding: 12, border: '1px solid #e5e7eb', borderRadius: 10 }}>
          <h3 style={{ marginTop: 0 }}>2) Upload PDF</h3>
          <label style={{ display: 'block', marginBottom: 10 }}>
            PDF file
            <input
              type="file"
              accept="application/pdf"
              onChange={(event) => setPdfFile(event.target.files?.[0] || null)}
              style={{ display: 'block', marginTop: 6 }}
            />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={shouldStamp}
              onChange={(event) => setShouldStamp(event.target.checked)}
            />
            Stamp this PDF with my saved signature
          </label>

          {shouldStamp ? (
            <div
              style={{
                marginTop: 10,
                padding: 10,
                border: '1px solid #d1d5db',
                borderRadius: 8,
                background: '#f8fafc',
              }}
            >
              <div style={{ fontWeight: 600, marginBottom: 8 }}>Signature placement (last page)</div>
              <label style={{ display: 'block', marginBottom: 8 }}>
                Left: {Math.round(stampPositionX * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={stampPositionX}
                  onChange={(event) => setStampPositionX(Number(event.target.value))}
                  style={{ display: 'block', width: '100%', marginTop: 4 }}
                />
              </label>
              <label style={{ display: 'block' }}>
                Top: {Math.round(stampPositionY * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={stampPositionY}
                  onChange={(event) => setStampPositionY(Number(event.target.value))}
                  style={{ display: 'block', width: '100%', marginTop: 4 }}
                />
              </label>

              <label style={{ display: 'block', marginTop: 8 }}>
                Size: {Math.round(stampScale * 100)}%
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.01}
                  value={stampScale}
                  onChange={(event) => setStampScale(Number(event.target.value))}
                  style={{ display: 'block', width: '100%', marginTop: 4 }}
                />
              </label>
            </div>
          ) : null}

          {shouldStamp && !hasSignature ? (
            <div style={{ marginTop: 8, color: '#b45309' }}>
              Signature required for stamping. Register signature first.
            </div>
          ) : null}
        </section>

        {isUploading ? (
          <div style={{ marginBottom: 10 }}>
            <div style={{ height: 8, background: '#e5e7eb', borderRadius: 9999 }}>
              <div
                style={{
                  width: `${uploadProgress}%`,
                  height: 8,
                  background: '#15803d',
                  borderRadius: 9999,
                  transition: 'width 120ms linear',
                }}
              />
            </div>
            <small>Upload progress: {uploadProgress}%</small>
          </div>
        ) : null}

        {errorMessage ? <div style={{ color: '#b91c1c', marginBottom: 8 }}>{errorMessage}</div> : null}
        {statusMessage ? <div style={{ color: '#166534', marginBottom: 8 }}>{statusMessage}</div> : null}

        <button type="submit" disabled={!canUpload || isUploading}>
          {isUploading ? 'Processing...' : 'Upload and Process PDF'}
        </button>
      </form>
    </div>
  );
};

export default PdfUploadAndStamp;
