import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Text } from '../../design/components/index.ts';

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
}

export function isQrCameraSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'BarcodeDetector' in window &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

export function QrScannerModal({
  open,
  onClose,
  onDetected,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (payload: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    let stream: MediaStream | null = null;
    let timerId: number | null = null;

    const start = async () => {
      setError(null);
      if (!isQrCameraSupported()) {
        setError(
          'Seu navegador não oferece leitura nativa de QR pela câmera. Cole o código Pix Copia e Cola manualmente.',
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const Ctor = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
        const detector = new Ctor({ formats: ['qr_code'] });

        const scan = async () => {
          if (!active || !videoRef.current) return;
          try {
            const results = await detector.detect(videoRef.current);
            const match = results.find((r) => r.rawValue && r.rawValue.trim().length > 10);
            if (match?.rawValue) {
              active = false;
              onDetected(match.rawValue.trim());
              return;
            }
          } catch {
            // Keep scanning on transient decode errors
          }
          if (active) {
            timerId = window.setTimeout(() => void scan(), 250);
          }
        };
        timerId = window.setTimeout(() => void scan(), 300);
      } catch (err) {
        setError(
          err instanceof Error
            ? `Não foi possível acessar a câmera: ${err.message}`
            : 'Permissão de câmera negada.',
        );
      }
    };

    void start();
    return () => {
      active = false;
      if (timerId !== null) window.clearTimeout(timerId);
      if (stream) {
        for (const t of stream.getTracks()) t.stop();
      }
    };
  }, [open, onDetected]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Ler QR Code Pix"
      actions={
        <Button variant="text" onClick={onClose}>
          Fechar
        </Button>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
        {error ? (
          <Text variant="bodySmall" color="muted">
            {error}
          </Text>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              style={{
                width: '100%',
                maxWidth: 320,
                aspectRatio: '1 / 1',
                objectFit: 'cover',
                borderRadius: 'var(--md-shape-lg)',
                background: '#000',
              }}
            />
            <Text variant="bodySmall" color="muted">
              Aponte a câmera para o QR Code Pix. A leitura é automática.
            </Text>
          </>
        )}
      </div>
    </Dialog>
  );
}
