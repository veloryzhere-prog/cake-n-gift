import { useEffect, useRef, useState } from 'react';
import { DecodeHintType } from '@zxing/library';
import { BrowserMultiFormatReader, BrowserCodeReader, BarcodeFormat } from '@zxing/browser';

type Props = {
  onDetected: (code: string) => void;
  onClose: () => void;
};

export default function BarcodeScanner({ onDetected, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const readerRef = useRef<any>(null);

  useEffect(() => {
    let mounted = true;
    let scanControls: { stop: () => void } | null = null;
    (async () => {
      try {
        setLoading(true);

        const videoEl = videoRef.current;
        if (!videoEl) throw new Error('No video element');

        const tryNative = async () => {
          const hasNative = typeof (window as any).BarcodeDetector !== 'undefined';
          if (hasNative && navigator.mediaDevices?.getUserMedia) {
            const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
            try {
              const detector = new (window as any).BarcodeDetector({ formats });
              readerRef.current = { detector, interval: undefined as any };

              const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
              if (!mounted) { stream.getTracks().forEach((t) => t.stop()); return; }
              videoEl.srcObject = stream;
              await videoEl.play();

              const interval = setInterval(async () => {
                try {
                  const results = await detector.detect(videoEl);
                  if (results && results.length > 0) {
                    const text = results[0].rawValue || results[0].rawData || '';
                    onDetected(String(text));
                    clearInterval(interval);
                    try { stream.getTracks().forEach((t) => t.stop()); } catch {}
                  }
                } catch (e) { /* ignore */ }
              }, 300);

              readerRef.current.interval = interval;
              setLoading(false);
              return true;
            } catch (e) {
              console.warn('Native BarcodeDetector failed', e);
            }
          }
          return false;
        };

        const nativeOk = await tryNative();
        if (nativeOk) return;

        if (!mounted) return;

        const formats = [
          BarcodeFormat.EAN_13,
          BarcodeFormat.EAN_8,
          BarcodeFormat.UPC_A,
          BarcodeFormat.UPC_E,
          BarcodeFormat.CODE_128,
        ];

        const hints = new Map<DecodeHintType, any>();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, formats);

        const codeReader = new BrowserMultiFormatReader(hints);
        readerRef.current = codeReader;

        const videoInputDevices = await BrowserCodeReader.listVideoInputDevices();
        let selectedDeviceId: string | undefined;
        if (videoInputDevices.length > 0) {
          const env = videoInputDevices.find((d: any) => /back|environment|rear/i.test(d.label));
          selectedDeviceId = env?.deviceId || videoInputDevices[0].deviceId;
        }

        scanControls = await codeReader.decodeFromVideoDevice(selectedDeviceId || undefined, videoEl, (result: any, err: any) => {
          if (result) {
            const text = result.getText();
            try { onDetected(text); } catch {}
            scanControls?.stop();
          }
        });

        setLoading(false);
      } catch (err: any) {
        console.error('Barcode scanner init error', err);
        const msg = err?.message || String(err);
        setError(msg.includes('NotAllowed') || msg.includes('Permission') ? 'Camera permission denied' : msg);
        setLoading(false);
      }
    })();

    return () => {
      mounted = false;
      scanControls?.stop();
      try {
        if (readerRef.current) {
          if ((readerRef.current as any).detector && (readerRef.current as any).interval) {
            clearInterval((readerRef.current as any).interval);
          }
          if ((readerRef.current as any).reset) {
            try { (readerRef.current as any).reset(); } catch {}
          }
        }
      } catch (e) {
        // ignore
      }
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = null;
      }
    };
  }, [onDetected]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="relative w-full max-w-2xl rounded-2xl bg-white p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Scan Barcode</h3>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="rounded-md bg-gray-100 px-3 py-1 text-sm">Close</button>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-lg bg-black">
          {loading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center text-white">Starting camera…</div>
          )}

          {error && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/70 text-white p-4">
              <div className="font-semibold">{error}</div>
              <div className="text-sm">Please check camera permissions and try again.</div>
              <button onClick={onClose} className="mt-2 rounded-lg bg-red-600 px-4 py-2 text-sm text-white">Close</button>
            </div>
          )}

          <video ref={videoRef} className="h-72 w-full object-cover" playsInline muted />

          {/* Scanner overlay box */}
          <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-40 w-96 max-w-full border-2 border-white/70">
            <div className="absolute inset-0 border-dashed border-white/40" />
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between text-sm text-gray-500">
          <div>Place barcode inside the box. Supports EAN/UPC/Code128.</div>
          <div>Scanning…</div>
        </div>
      </div>
    </div>
  );
}
