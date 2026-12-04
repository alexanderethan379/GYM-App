import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BarcodeDetector as ZxingDetector, prepareZXingModule } from 'barcode-detector/ponyfill';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { Button } from '../../ui/kit';

/**
 * Camera barcode scanner. Uses the browser's built-in BarcodeDetector where it
 * exists (Chrome on Android) and a bundled ZXing WebAssembly decoder
 * elsewhere (iPhone Safari). The WASM file ships with the app, so scanning
 * works offline once the app is installed.
 */

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const;

interface Detector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}

let zxingPrepared = false;

async function createDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } })
    .BarcodeDetector;
  if (Native) {
    try {
      const supported = await Native.getSupportedFormats();
      if (FORMATS.every((f) => supported.includes(f))) return new Native({ formats: [...FORMATS] });
    } catch {
      // Fall through to ZXing.
    }
  }
  if (!zxingPrepared) {
    await prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) },
      fireImmediately: true,
    });
    zxingPrepared = true;
  }
  return new ZxingDetector({ formats: [...FORMATS] });
}

export default function BarcodeScanner({ onDetected, onCancel }: { onDetected: (code: string) => void; onCancel: () => void }): ReactNode {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const done = useRef(false);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    let cancelled = false;
    // Require the same code on two consecutive frames to avoid misreads.
    let last = '';

    async function start(): Promise<void> {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('The camera is only available on the HTTPS (deployed) version of the app. Type the barcode instead.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch {
        setError('Camera permission was refused. Allow it in your browser settings, or type the barcode.');
        return;
      }
      if (cancelled || !video.current) return;
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      let detector: Detector;
      try {
        detector = await createDetector();
      } catch {
        setError("The barcode reader couldn't start. Type the barcode instead.");
        return;
      }
      const tick = async (): Promise<void> => {
        if (cancelled || done.current || !video.current) return;
        try {
          if (video.current.readyState >= 2) {
            const found = await detector.detect(video.current);
            const code = found[0]?.rawValue;
            if (code && code === last) {
              done.current = true;
              navigator.vibrate?.(80);
              onDetected(code);
              return;
            }
            last = code ?? '';
          }
        } catch {
          // A frame that can't be decoded is normal; keep going.
        }
        timer = window.setTimeout(() => void tick(), 150);
      };
      void tick();
    }
    void start();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  return (
    <div className="space-y-2">
      {error ? (
        <p className="rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm text-warn">{error}</p>
      ) : (
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={video} className="aspect-[4/3] w-full object-cover" playsInline muted />
          <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-accent/80" />
          <p className="absolute inset-x-0 bottom-2 text-center text-xs text-white/80">Hold the barcode inside the box</p>
        </div>
      )}
      <Button className="w-full" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
