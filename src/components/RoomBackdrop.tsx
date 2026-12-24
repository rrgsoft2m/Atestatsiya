import { useEffect, useRef, useState } from 'react';

const ROOM_POSTER =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034003_29e8ed68-a208-4a3c-8915-9aaf912a08c1.png&w=1344&q=85';

const ROOM_VIDEO =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261214_034208_f6f4ee52-2ecb-451d-a587-61097b6994c8.mp4';

interface RoomBackdropProps {
  dimmed?: boolean;
}

export function RoomBackdrop({ dimmed = false }: RoomBackdropProps) {
  const vARef = useRef<HTMLVideoElement | null>(null);
  const vBRef = useRef<HTMLVideoElement | null>(null);
  const [posterOk, setPosterOk] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const vA = vARef.current;
    const vB = vBRef.current;
    if (!vA || !vB) return;

    let active: HTMLVideoElement = vA;
    let standby: HTMLVideoElement = vB;
    let switching = false;
    let rafId = 0;

    const startPlayback = () => {
      vA.play().catch(() => {
        // autoplay may be blocked; poster remains visible
      });
    };

    const onFirstFrame = () => {
      vA.style.transition = 'opacity 0.6s ease';
      vA.style.opacity = '1';
    };

    vA.addEventListener('loadeddata', onFirstFrame, { once: true });
    startPlayback();

    const tick = () => {
      if (active.readyState >= 2 && active.currentTime >= 4.84 && !switching) {
        switching = true;
        standby.currentTime = 0;
        standby.style.transition = 'none';
        standby.style.opacity = '0';
        standby.style.zIndex = '2';
        active.style.zIndex = '1';
        standby
          .play()
          .then(() => {
            const fadeStart = performance.now();
            const fade = () => {
              const t = Math.min(1, (performance.now() - fadeStart) / 200);
              standby.style.opacity = String(t);
              if (t < 1) {
                rafId = requestAnimationFrame(fade);
              } else {
                active.pause();
                active.currentTime = 0;
                active.style.opacity = '0';
                const prev = active;
                active = standby;
                standby = prev;
                switching = false;
                rafId = requestAnimationFrame(tick);
              }
            };
            rafId = requestAnimationFrame(fade);
          })
          .catch(() => {
            switching = false;
            rafId = requestAnimationFrame(tick);
          });
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      vA.removeEventListener('loadeddata', onFirstFrame);
      vA.pause();
      vB.pause();
    };
  }, [reducedMotion]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden casebook-room-bg pointer-events-none select-none">
      {posterOk && (
        <img
          src={ROOM_POSTER}
          alt=""
          aria-hidden="true"
          onError={() => setPosterOk(false)}
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
      )}

      {!reducedMotion && posterOk && (
        <>
          <video
            ref={vARef}
            src={ROOM_VIDEO}
            muted
            playsInline
            preload="auto"
            className="absolute inset-0 w-full h-full object-cover opacity-0"
            style={{ zIndex: 1 }}
          />
          <video
            ref={vBRef}
            src={ROOM_VIDEO}
            muted
            playsInline
            preload="auto"
            className="absolute inset-0 w-full h-full object-cover opacity-0"
            style={{ zIndex: 0 }}
          />
        </>
      )}

      {/* Subtle warm vignette matching Casebook spec */}
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          zIndex: 3,
          background:
            'radial-gradient(120% 90% at 50% 45%, rgba(44,24,14,0.12) 45%, rgba(36,14,6,0.52) 100%)',
        }}
      />
      {dimmed && (
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            zIndex: 4,
            background: 'rgba(30, 14, 7, 0.56)',
            backdropFilter: 'blur(4px)',
          }}
        />
      )}
    </div>
  );
}
