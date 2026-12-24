import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

const ASSETS = {
  base07:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034007_b4b15e7e-e1ed-48a2-85a0-dc5e5155e508.png&w=1024&q=85',
  base08:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034013_beb9b956-06b3-4e2a-8ede-ee2f07f7683f.png&w=1024&q=85',
  base09:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034016_39e9e409-1173-4e6e-bfa3-85a47ad936d7.png&w=1024&q=85',
  ink07:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034156_cea30f73-b579-446b-a409-0f2b56f21287.png&w=1024&q=85',
  ink08:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034158_7717ba5f-0d0a-459b-8f22-b887d68c4832.png&w=1024&q=85',
  ink09:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034200_3920ab23-51b1-4bff-852b-fddc1e3f78e4.png&w=1024&q=85',
  sheetA:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034009_57542f19-154a-4c62-84f3-b8fc1f4aa3da.png&w=1024&q=85',
  sheetB:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034011_8cbe4471-2567-4bf0-9f69-75d50e509a94.png&w=1024&q=85',
  sheet08:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034015_cacc2e5b-668d-4355-ad8b-deeda9d453c8.png&w=1024&q=85',
  sheet09:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034054_9e20b0d9-1ac3-4993-94e5-2eb067d44fb9.png&w=1024&q=85',
};

export const PORTRAIT_URL =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261214_034005_ac46948f-615e-4d89-b55f-28328895fd24.png&w=660&q=85';

type SpriteDef = { sheet: keyof typeof ASSETS; x: number; y: number; w: number; h: number };

const SPRITES: Record<string, SpriteDef> = {
  magnifier: { sheet: 'sheetA', x: 116, y: 22, w: 275, h: 484 },
  suspect07: { sheet: 'sheetA', x: 530, y: 92, w: 469, h: 329 },
  photo07a: { sheet: 'sheetA', x: 66, y: 555, w: 382, h: 419 },
  photo07b: { sheet: 'sheetA', x: 577, y: 556, w: 377, h: 423 },
  note: { sheet: 'sheetB', x: 24, y: 66, w: 466, h: 392 },
  binder: { sheet: 'sheetB', x: 550, y: 175, w: 448, h: 228 },
  banner: { sheet: 'sheetB', x: 13, y: 675, w: 487, h: 174 },
  pin: { sheet: 'sheetB', x: 639, y: 654, w: 130, h: 202 },
  watch: { sheet: 'sheet08', x: 28, y: 22, w: 462, h: 462 },
  suspect08: { sheet: 'sheet08', x: 524, y: 73, w: 474, h: 383 },
  photo08a: { sheet: 'sheet08', x: 60, y: 532, w: 388, h: 459 },
  photo08b: { sheet: 'sheet08', x: 567, y: 534, w: 388, h: 457 },
  key: { sheet: 'sheet09', x: 12, y: 32, w: 465, h: 438 },
  suspect09: { sheet: 'sheet09', x: 516, y: 72, w: 494, h: 371 },
  photo09a: { sheet: 'sheet09', x: 58, y: 512, w: 393, h: 467 },
  photo09b: { sheet: 'sheet09', x: 572, y: 515, w: 386, h: 467 },
};

// Exact Casebook projection constants
const BOOK_W = 900;
const BOOK_H = 605;
const POSE_CX = 528.741;
const POSE_CY = 295.829;
const POSE_S = 0.984;
const POSE_RX = 19.846;
const POSE_RY = 22.04;
const POSE_RZ = -11.131;
const POSE_P = 1428.395;

const DEG = Math.PI / 180;

function project(u: number, v: number, z: number, tiltX: number, tiltY: number): [number, number] {
  const x = (u - BOOK_W / 2) * POSE_S;
  const y = (v - BOOK_H / 2) * POSE_S;
  const zz = z * POSE_S;
  const a = (POSE_RY + tiltY) * DEG;
  const b = (POSE_RX + tiltX) * DEG;
  const c = POSE_RZ * DEG;

  const x1 = x * Math.cos(a) + zz * Math.sin(a);
  const z1 = -x * Math.sin(a) + zz * Math.cos(a);
  const y2 = y * Math.cos(b) - z1 * Math.sin(b);
  const z2 = y * Math.sin(b) + z1 * Math.cos(b);
  const X = x1 * Math.cos(c) - y2 * Math.sin(c);
  const Y = x1 * Math.sin(c) + y2 * Math.cos(c);
  const k = POSE_P / (POSE_P - z2);
  return [POSE_CX + X * k, POSE_CY + Y * k];
}

function unproject(sx: number, sy: number, z: number, tiltX: number, tiltY: number): [number, number] {
  let u = BOOK_W / 2;
  let v = BOOK_H / 2;
  for (let i = 0; i < 12; i++) {
    const [cx, cy] = project(u, v, z, tiltX, tiltY);
    const errX = sx - cx;
    const errY = sy - cy;
    if (Math.abs(errX) < 0.05 && Math.abs(errY) < 0.05) break;
    const [ux, uy] = project(u + 1, v, z, tiltX, tiltY);
    const [vx, vy] = project(u, v + 1, z, tiltX, tiltY);
    const j00 = ux - cx;
    const j10 = uy - cy;
    const j01 = vx - cx;
    const j11 = vy - cy;
    const det = j00 * j11 - j01 * j10;
    if (Math.abs(det) < 1e-6) break;
    u += (j11 * errX - j01 * errY) / det;
    v += (-j10 * errX + j00 * errY) / det;
  }
  return [u, v];
}

function placedCenter(u: number, v: number, z: number): [number, number] {
  const [sx, sy] = project(u, v, 0, 0, 0);
  return unproject(sx, sy, z, 0, 0);
}

function spriteStyle(name: string): React.CSSProperties {
  const sp = SPRITES[name];
  const bgW = (1024 / sp.w) * 100;
  const bgH = (1024 / sp.h) * 100;
  const posX = (sp.x / (1024 - sp.w)) * 100;
  const posY = (sp.y / (1024 - sp.h)) * 100;
  return {
    backgroundImage: `url(${ASSETS[sp.sheet]})`,
    backgroundSize: `${bgW}% ${bgH}%`,
    backgroundPosition: `${posX}% ${posY}%`,
    backgroundRepeat: 'no-repeat',
    aspectRatio: `${sp.w} / ${sp.h}`,
    width: '100%',
  };
}

export interface CaseSpread {
  index: number;
  banner: string;
  baseImg: string;
  inkImg: string;
  suspect: { sprite: string; x: number; y: number; w: number; r: number };
  photoA: { sprite: string; x: number; y: number; w: number; r: number };
  photoB: { sprite: string; x: number; y: number; w: number; r: number };
  cutout?: { sprite: string; x: number; y: number; w: number; r: number; label: string };
  points: [number, number][];
  closed: boolean;
  title: string;
  copyP1: string;
  copyP2: string;
  noteLine1: string;
  noteLine2: string;
}

export const CASE_SPREADS: CaseSpread[] = [
  {
    index: 0,
    banner: '— Bo‘lim 01 —',
    baseImg: ASSETS.base07,
    inkImg: ASSETS.ink07,
    suspect: { sprite: 'suspect07', x: 722, y: 168, w: 352, r: -5 },
    photoA: { sprite: 'photo07a', x: 572, y: 352, w: 182, r: -3 },
    photoB: { sprite: 'photo07b', x: 697, y: 434, w: 178, r: 8 },
    points: [
      [163, 231],
      [96, 394],
      [261, 363],
    ],
    closed: true,
    title: 'Attestatsiya 2026',
    copyP1:
      "O'qituvchilar uchun malaka toifasi sinovlariga tayyorgarlik jurnali. Ism-familiyangiz va maktabingizni kiriting, so'ng savollar soni hamda vaqtni belgilab testni boshlang.",
    copyP2:
      "Lupani sahifa bo'ylab sekin yurgizib ko'ring — ko'rinmas siyoh ostidagi yashirin belgilar 1.65× kattalashib namoyon bo'ladi.",
    noteLine1: 'Attestatsiya',
    noteLine2: '10–50 ta savol',
  },
  {
    index: 1,
    banner: '— Bo‘lim 02 —',
    baseImg: ASSETS.base08,
    inkImg: ASSETS.ink08,
    suspect: { sprite: 'suspect08', x: 722, y: 168, w: 352, r: -4 },
    photoA: { sprite: 'photo08a', x: 690, y: 388, w: 168, r: -4 },
    photoB: { sprite: 'photo08b', x: 800, y: 472, w: 160, r: 6 },
    cutout: { sprite: 'watch', x: 566, y: 520, w: 128, r: -10, label: 'Soat' },
    points: [
      [379, 283],
      [341, 440],
      [501, 408],
    ],
    closed: false,
    title: 'Smart-Navbat & Xatolarim',
    copyP1:
      "Smart-Navbat rejimi har safar siz hali ishlamagan yangi savollarni birinchi chiqaradi. Xatolarim bo'limi esa oldin xato qilgan savollaringizni alohida mustahkamlash imkonini beradi.",
    copyP2:
      "Mashg'ulotda har bir javob darhol tekshiriladi, Imtihon rejimida esa vaqt tugashi bilan natija avtomatik hisoblanadi.",
    noteLine1: 'Rejimlar:',
    noteLine2: 'Imtihon · Erkin',
  },
  {
    index: 2,
    banner: '— Bo‘lim 03 —',
    baseImg: ASSETS.base09,
    inkImg: ASSETS.ink09,
    suspect: { sprite: 'suspect09', x: 722, y: 168, w: 352, r: -5 },
    photoA: { sprite: 'photo09a', x: 690, y: 388, w: 168, r: -3 },
    photoB: { sprite: 'photo09b', x: 800, y: 472, w: 160, r: 7 },
    cutout: { sprite: 'key', x: 566, y: 522, w: 128, r: 8, label: 'Kalit' },
    points: [
      [251, 322],
      [386, 290],
      [51, 540],
    ],
    closed: false,
    title: 'Telegram & Admin',
    copyP1:
      "Har bir yakunlangan test natijasi — to'g'ri, noto'g'ri soni, foizi va sarflangan vaqti — Telegram bot orqali belgilangan guruhga zudlik bilan yuboriladi.",
    copyP2:
      "Admin panelida JSON yoki Word (.docx) fayllardan test yuklash, maktablar kesimidagi o'zlashtirish foizini ko'rish mumkin.",
    noteLine1: 'Yuklash:',
    noteLine2: '.JSON · .DOCX',
  },
];

interface CasebookStageProps {
  activeCase: number;
  onChangeCase: (nextIdx: number) => void;
  totalQuestions: number;
  packTitle: string;
}

export function CasebookStage({
  activeCase,
  onChangeCase,
  totalQuestions,
  packTitle,
}: CasebookStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bookRef = useRef<HTMLDivElement | null>(null);
  const lensHolderRef = useRef<HTMLDivElement | null>(null);
  const lensInnerRef = useRef<HTMLDivElement | null>(null);
  const lensImgRef = useRef<HTMLDivElement | null>(null);

  const [imagesOk, setImagesOk] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Preload spreads so turning never flashes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);

    const urls = Object.values(ASSETS);
    let broken = false;
    urls.forEach((url) => {
      const img = new Image();
      img.onerror = () => {
        if (!broken) {
          broken = true;
          setImagesOk(false);
        }
      };
      img.src = url;
    });

    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Spring-driven 3D tilt + magnifier lens refs
  const stateRef = useRef({
    tiltX: 0,
    tiltY: 0,
    velTiltX: 0,
    velTiltY: 0,
    targetTiltX: 0,
    targetTiltY: 0,
    lensU: 440,
    lensV: 270,
    lensR: -23,
    velU: 0,
    velV: 0,
    velR: 0,
    targetU: 440,
    targetV: 270,
    targetR: -23,
    hoveringBook: false,
    leaveTimer: 0 as number | ReturnType<typeof setTimeout>,
  });

  // Compute rest lens point once (positioned over the bridge right above the banner so banner reads clearly)
  const restLens = useMemo(() => unproject(530, 260, 44, 0, 0), []);
  useEffect(() => {
    stateRef.current.lensU = restLens[0];
    stateRef.current.lensV = restLens[1];
    stateRef.current.targetU = restLens[0];
    stateRef.current.targetV = restLens[1];
  }, [restLens]);

  // Magnifier geometry constants
  const MAG_WIDTH = 182;
  const MAG_SCALE = MAG_WIDTH / 275;
  const RING_X = 137 * MAG_SCALE;
  const RING_Y = 138 * MAG_SCALE;
  const LENS_R = 101 * MAG_SCALE;
  const ZOOM = 1.65;

  const updatePointerAim = useCallback(
    (clientX: number, clientY: number) => {
      const st = stateRef.current;
      const vw = window.innerWidth || 1440;
      const vh = window.innerHeight || 900;
      st.targetTiltX = -((clientY / vh) - 0.5) * 9;
      st.targetTiltY = ((clientX / vw) - 0.5) * 11;

      const stageEl = stageRef.current;
      if (!stageEl) return;
      const rect = stageEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const sx = ((clientX - rect.left) / rect.width) * 1020;
      const sy = ((clientY - rect.top) / rect.height) * 700;

      const [u, v] = unproject(sx, sy, 44, st.tiltX, st.tiltY);
      if (u >= -10 && u <= BOOK_W + 10 && v >= -10 && v <= BOOK_H + 10) {
        if (st.leaveTimer) {
          clearTimeout(st.leaveTimer as number);
          st.leaveTimer = 0;
        }
        st.hoveringBook = true;
        st.targetU = Math.max(12, Math.min(BOOK_W - 12, u));
        st.targetV = Math.max(12, Math.min(BOOK_H - 12, v));
        st.targetR = -23 + ((st.targetU - BOOK_W / 2) / (BOOK_W / 2)) * 10;
      } else if (st.hoveringBook) {
        st.hoveringBook = false;
        if (st.leaveTimer) clearTimeout(st.leaveTimer as number);
        st.leaveTimer = window.setTimeout(() => {
          st.targetU = restLens[0];
          st.targetV = restLens[1];
          st.targetR = -23;
        }, 700);
      }
    },
    [restLens]
  );

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (reducedMotion) return;
      updatePointerAim(e.clientX, e.clientY);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [reducedMotion, updatePointerAim]);

  // Animation loop for smooth 3D book tilt & magnifier lens
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const applyTransform = () => {
      const st = stateRef.current;
      if (bookRef.current) {
        bookRef.current.style.transform = `rotateZ(${POSE_RZ}deg) rotateX(${POSE_RX + st.tiltX}deg) rotateY(${POSE_RY + st.tiltY}deg) scale(${POSE_S})`;
      }
      if (lensHolderRef.current) {
        lensHolderRef.current.style.left = `${st.lensU - RING_X}px`;
        lensHolderRef.current.style.top = `${st.lensV - RING_Y}px`;
        lensHolderRef.current.style.transform = `translateZ(44px) rotate(${st.lensR}deg)`;
      }
      if (lensInnerRef.current) {
        lensInnerRef.current.style.transform = `rotate(${-st.lensR}deg)`;
      }
      if (lensImgRef.current) {
        const tx = LENS_R - st.lensU * ZOOM;
        const ty = LENS_R - st.lensV * ZOOM;
        lensImgRef.current.style.transform = `translate(${tx}px, ${ty}px)`;
      }
    };

    if (reducedMotion) {
      applyTransform();
      return;
    }

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;

      // Tilt springs
      const fX = (st.targetTiltX - st.tiltX) * 40 - st.velTiltX * 11;
      st.velTiltX += fX * dt;
      st.tiltX += st.velTiltX * dt;

      const fY = (st.targetTiltY - st.tiltY) * 40 - st.velTiltY * 11;
      st.velTiltY += fY * dt;
      st.tiltY += st.velTiltY * dt;

      // Lens springs
      const fU = (st.targetU - st.lensU) * 120 - st.velU * 20;
      st.velU += fU * dt;
      st.lensU += st.velU * dt;

      const fV = (st.targetV - st.lensV) * 120 - st.velV * 20;
      st.velV += fV * dt;
      st.lensV += st.velV * dt;

      const fR = (st.targetR - st.lensR) * 80 - st.velR * 16;
      st.velR += fR * dt;
      st.lensR += st.velR * dt;

      applyTransform();
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [LENS_R, RING_X, RING_Y, ZOOM, reducedMotion]);

  const current = CASE_SPREADS[activeCase] || CASE_SPREADS[0];

  // Placed coordinates for persistent elements
  const notePos = useMemo(() => placedCenter(128, 104, 16), []);
  const leftBinderPos = useMemo(() => placedCenter(8, 423, 22), []);
  const bannerPos = useMemo(() => placedCenter(238, 512, 7), []);
  const suspectPos = useMemo(
    () => placedCenter(current.suspect.x, current.suspect.y, 13),
    [current.suspect.x, current.suspect.y]
  );
  const topBinderPos = useMemo(
    () => placedCenter(current.suspect.x + current.suspect.w * 0.44, current.suspect.y - 46, 24),
    [current.suspect.x, current.suspect.y, current.suspect.w]
  );
  const photoAPos = useMemo(
    () => placedCenter(current.photoA.x, current.photoA.y, 11),
    [current.photoA.x, current.photoA.y]
  );
  const photoBPos = useMemo(
    () => placedCenter(current.photoB.x, current.photoB.y, 14),
    [current.photoB.x, current.photoB.y]
  );
  const cutoutPos = useMemo(
    () => (current.cutout ? placedCenter(current.cutout.x, current.cutout.y, 26) : null),
    [current.cutout]
  );

  const stringPath = useMemo(() => {
    if (current.points.length < 2) return '';
    const parts = current.points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px} ${py}`);
    if (current.closed) parts.push('Z');
    return parts.join(' ');
  }, [current]);

  const shadowFilter =
    'drop-shadow(0 5px 5px rgba(40,16,4,0.33)) drop-shadow(0 14px 16px rgba(40,16,4,0.18))';

  return (
    <div
      ref={stageRef}
      className="relative select-none"
      style={{
        width: 1020,
        height: 700,
        perspective: `${POSE_P}px`,
        perspectiveOrigin: `${POSE_CX}px ${POSE_CY}px`,
      }}
      onTouchMove={(e) => {
        const touch = e.touches[0];
        if (touch) updatePointerAim(touch.clientX, touch.clientY);
      }}
    >
      <div
        ref={bookRef}
        className="absolute"
        style={{
          left: 78.7,
          top: -6.7,
          width: BOOK_W,
          height: BOOK_H,
          transformStyle: 'preserve-3d',
          transformOrigin: 'center center',
          transform: `rotateZ(${POSE_RZ}deg) rotateX(${POSE_RX}deg) rotateY(${POSE_RY}deg) scale(${POSE_S})`,
        }}
      >
        {/* Ground shadow */}
        <div
          className="absolute rounded-[18px]"
          style={{
            inset: '18px -6px -22px 26px',
            transform: 'translateZ(-40px)',
            background: 'rgba(40,14,4,0.55)',
            filter: 'blur(26px)',
          }}
        />

        {/* Thickness slabs */}
        <div
          className="absolute rounded-[10px]"
          style={{
            inset: '6px -3px -7px 3px',
            transform: 'translateZ(-9px)',
            background: '#3b2a1f',
          }}
        />
        <div
          className="absolute rounded-[10px]"
          style={{
            inset: '4px -2px -5px 2px',
            transform: 'translateZ(-6px)',
            background: '#d9c8b0',
          }}
        />
        <div
          className="absolute rounded-[10px]"
          style={{
            inset: '2px -1px -3px 1px',
            transform: 'translateZ(-3px)',
            background: '#e6d7c1',
          }}
        />

        {/* Open book spread */}
        <div
          className="absolute inset-0 flex rounded-[8px] overflow-hidden"
          style={{
            boxShadow: 'inset 0 0 0 1px rgba(58,38,24,0.22)',
            backgroundColor: '#f3e8d5',
          }}
        >
          {imagesOk ? (
            <>
              <div
                className="w-[450px] h-[605px]"
                style={{
                  backgroundImage: `url(${current.baseImg})`,
                  backgroundSize: '900px 605px',
                  backgroundPosition: '0 0',
                  backfaceVisibility: 'hidden',
                }}
              />
              <div
                className="w-[450px] h-[605px]"
                style={{
                  backgroundImage: `url(${current.baseImg})`,
                  backgroundSize: '900px 605px',
                  backgroundPosition: '-450px 0',
                  backfaceVisibility: 'hidden',
                }}
              />
            </>
          ) : (
            <div className="w-full h-full flex paper-ruled">
              <div className="w-[450px] h-full p-10 flex flex-col justify-between border-r border-[#c8b294]">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#b02a20]">
                    Attestatsiya jurnali
                  </p>
                  <h3 className="font-display text-4xl font-black text-[#3a2618] mt-2 leading-tight">
                    {packTitle}
                  </h3>
                  <p className="text-sm text-[#6e523d] mt-3">{current.copyP1}</p>
                </div>
                <div className="font-hand text-3xl text-[#b02a20]">
                  Bazada {totalQuestions} ta savol tayyor
                </div>
              </div>
              <div className="w-[450px] h-full p-10 flex flex-col justify-between">
                <div className="border-2 border-dashed border-[#c8b294] rounded-lg p-6 bg-[#f7efe4]/70">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#6e523d]">
                    Holat
                  </div>
                  <div className="font-display text-2xl font-black text-[#3a2618] mt-1">
                    {current.title}
                  </div>
                  <p className="text-sm text-[#6e523d] mt-2">{current.copyP2}</p>
                </div>
              </div>
            </div>
          )}

          {/* Soft center gutter shadow */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 left-[415px] w-[70px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(58,38,24,0) 0%, rgba(58,38,24,0.2) 50%, rgba(58,38,24,0) 100%)',
            }}
          />
        </div>

        {/* Red string SVG */}
        <svg
          viewBox={`0 0 ${BOOK_W} ${BOOK_H}`}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            transform: 'translateZ(3px)',
            filter: 'drop-shadow(0 2px 1.5px rgba(40,10,4,0.35))',
          }}
        >
          <path
            d={stringPath}
            fill="none"
            stroke="#b02a20"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Red map pins */}
        {current.points.map(([px, py], i) => {
          const [ux, uy] = placedCenter(px, py + 9, 5);
          return (
            <div
              key={`${current.index}-pin-${i}`}
              aria-hidden="true"
              className="absolute pointer-events-none"
              style={{
                left: ux - 11,
                top: uy - 17,
                width: 22,
                transform: 'translateZ(5px)',
                filter: shadowFilter,
              }}
            >
              {imagesOk ? (
                <div style={spriteStyle('pin')} />
              ) : (
                <div className="w-5 h-5 rounded-full bg-[#b02a20] border-2 border-[#f6ece0] shadow" />
              )}
            </div>
          );
        })}

        {/* Photo A */}
        <div
          className="absolute transition-transform duration-300 hover:scale-105"
          style={{
            left: photoAPos[0] - current.photoA.w / 2,
            top: photoAPos[1] - (current.photoA.w * 1.12) / 2,
            width: current.photoA.w,
            transform: `translateZ(11px) rotate(${current.photoA.r}deg)`,
            filter: shadowFilter,
          }}
        >
          {imagesOk && <div style={spriteStyle(current.photoA.sprite)} />}
        </div>

        {/* Photo B */}
        <div
          className="absolute transition-transform duration-300 hover:scale-105"
          style={{
            left: photoBPos[0] - current.photoB.w / 2,
            top: photoBPos[1] - (current.photoB.w * 1.14) / 2,
            width: current.photoB.w,
            transform: `translateZ(14px) rotate(${current.photoB.r}deg)`,
            filter: shadowFilter,
          }}
        >
          {imagesOk && <div style={spriteStyle(current.photoB.sprite)} />}
        </div>

        {/* Suspect / Case card */}
        <div
          className="absolute transition-transform duration-300 hover:scale-[1.03]"
          style={{
            left: suspectPos[0] - current.suspect.w / 2,
            top: suspectPos[1] - (current.suspect.w * 0.72) / 2,
            width: current.suspect.w,
            transform: `translateZ(13px) rotate(${current.suspect.r}deg)`,
            filter: shadowFilter,
          }}
        >
          {imagesOk && <div style={spriteStyle(current.suspect.sprite)} />}
        </div>

        {/* Cut-out object (watch or key) */}
        {current.cutout && cutoutPos && imagesOk && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: cutoutPos[0] - current.cutout.w / 2,
              top: cutoutPos[1] - current.cutout.w / 2,
              width: current.cutout.w,
              transform: `translateZ(26px) rotate(${current.cutout.r}deg) rotateX(-22deg)`,
              transformOrigin: '50% 100%',
              filter: shadowFilter,
            }}
          >
            <div style={spriteStyle(current.cutout.sprite)} />
          </div>
        )}

        {/* Top binder clip on card */}
        {imagesOk && (
          <div
            aria-hidden="true"
            className="absolute pointer-events-none"
            style={{
              left: topBinderPos[0] - 64,
              top: topBinderPos[1] - 32,
              width: 128,
              transform: 'translateZ(24px) rotate(84deg)',
              filter: shadowFilter,
            }}
          >
            <div style={spriteStyle('binder')} />
          </div>
        )}

        {/* Left binder clip */}
        {imagesOk && (
          <div
            aria-hidden="true"
            className="absolute pointer-events-none"
            style={{
              left: leftBinderPos[0] - 75,
              top: leftBinderPos[1] - 38,
              width: 150,
              transform: 'translateZ(22px) rotate(90deg)',
              filter: shadowFilter,
            }}
          >
            <div style={spriteStyle('binder')} />
          </div>
        )}

        {/* Torn note with Uzbek quick facts */}
        <div
          className="absolute animate-note-sway"
          style={{
            left: notePos[0] - 131,
            top: notePos[1] - 110,
            width: 262,
            transformOrigin: '50% 6%',
            filter: shadowFilter,
          }}
        >
          {imagesOk ? (
            <div className="relative" style={spriteStyle('note')}>
              <div className="absolute inset-x-[16%] top-[24%] bottom-[22%] flex flex-col items-center justify-center rounded-sm bg-[#f3ead7]/95 px-3 py-2 text-center shadow-[inset_0_0_0_1px_rgba(110,82,61,0.18)]">
                <span className="font-hand text-[28px] leading-none text-[#b02a20]">
                  {current.noteLine1}
                </span>
                <span className="font-hand text-[23px] leading-tight text-[#3a2618] mt-1">
                  {current.noteLine2}
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6e523d] mt-1.5 tabular-nums">
                  {totalQuestions} ta test bazada
                </span>
              </div>
            </div>
          ) : (
            <div className="p-4 paper-surface border border-[#c8b294] shadow-md rounded text-center">
              <div className="font-hand text-2xl text-[#b02a20]">{current.noteLine1}</div>
              <div className="font-hand text-xl text-[#3a2618]">{current.noteLine2}</div>
            </div>
          )}
        </div>

        {/* Ribbon banner with handwritten Uzbek title */}
        <div
          className="absolute pointer-events-none"
          style={{
            left: bannerPos[0] - 196,
            top: bannerPos[1] - 70,
            width: 392,
            transform: 'translateZ(7px) rotate(4deg)',
            filter: shadowFilter,
          }}
        >
          {imagesOk ? (
            <div className="relative" style={spriteStyle('banner')}>
              <div
                className="absolute flex items-center justify-center whitespace-nowrap"
                style={{ inset: '0 0 14% 0' }}
              >
                <span className="font-hand text-[44px] font-bold text-[#3a2618] tracking-wide">
                  {current.banner}
                </span>
              </div>
            </div>
          ) : (
            <div className="bg-[#f3e8d5] border border-[#b89f7e] shadow-md py-2 px-6 text-center rounded">
              <span className="font-hand text-4xl font-bold text-[#3a2618]">{current.banner}</span>
            </div>
          )}
        </div>

        {/* LB Diamond Tab */}
        <button
          type="button"
          onClick={() => onChangeCase(Math.max(0, activeCase - 1))}
          disabled={activeCase <= 0}
          aria-label="Oldingi bo'lim"
          className="group absolute flex flex-col items-center justify-center gap-1.5 bg-transparent border-0 cursor-pointer disabled:opacity-45 disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#f3d9b8] focus-visible:outline-offset-4 rounded"
          style={{
            left: -68,
            top: 263,
            width: 64,
            height: 110,
            transform: 'translateZ(10px)',
          }}
        >
          <svg
            width="44"
            height="68"
            viewBox="0 0 44 68"
            className="transition-transform duration-300 group-hover:scale-110 group-disabled:scale-100"
            style={{ filter: 'drop-shadow(0 4px 6px rgba(30,10,2,0.45))' }}
          >
            <path d="M22 2 42 34 22 66 2 34Z" fill="#111" stroke="#f2f2f2" strokeWidth="2.4" />
            <path
              d="M26 22 15 34l11 12"
              fill="none"
              stroke="#fff"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="w-10 py-0.5 text-center rounded-[5px] bg-[#111] border-[1.5px] border-[#ddd] text-[13px] font-extrabold text-white leading-none">
            LB
          </span>
        </button>

        {/* RB Diamond Tab */}
        <button
          type="button"
          onClick={() => onChangeCase(Math.min(CASE_SPREADS.length - 1, activeCase + 1))}
          disabled={activeCase >= CASE_SPREADS.length - 1}
          aria-label="Keyingi bo'lim"
          className="group absolute flex flex-col items-center justify-center gap-1.5 bg-transparent border-0 cursor-pointer disabled:opacity-45 disabled:cursor-default focus-visible:outline-2 focus-visible:outline-[#f3d9b8] focus-visible:outline-offset-4 rounded"
          style={{
            left: 898,
            top: 263,
            width: 64,
            height: 110,
            transform: 'translateZ(10px)',
          }}
        >
          <svg
            width="44"
            height="68"
            viewBox="0 0 44 68"
            className="transition-transform duration-300 group-hover:scale-110 group-disabled:scale-100"
            style={{ filter: 'drop-shadow(0 4px 6px rgba(30,10,2,0.45))' }}
          >
            <path d="M22 2 42 34 22 66 2 34Z" fill="#111" stroke="#f2f2f2" strokeWidth="2.4" />
            <path
              d="M18 22l11 12-11 12"
              fill="none"
              stroke="#fff"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="w-10 py-0.5 text-center rounded-[5px] bg-[#111] border-[1.5px] border-[#ddd] text-[13px] font-extrabold text-white leading-none">
            RB
          </span>
        </button>

        {/* Interactive Brass Magnifying Glass revealing cyan ink clues at 1.65x */}
        {imagesOk && (
          <div
            ref={lensHolderRef}
            className="absolute pointer-events-none"
            style={{
              width: MAG_WIDTH,
              left: restLens[0] - RING_X,
              top: restLens[1] - RING_Y,
              transformOrigin: `${RING_X}px ${RING_Y}px`,
              transform: 'translateZ(44px) rotate(-23deg)',
              filter: 'drop-shadow(0 10px 14px rgba(30,12,4,0.4))',
            }}
          >
            {/* Circular magnifying glass showing cyan clue ink */}
            <div
              className="absolute rounded-full overflow-hidden"
              style={{
                left: RING_X - LENS_R,
                top: RING_Y - LENS_R,
                width: LENS_R * 2,
                height: LENS_R * 2,
                backgroundColor: '#efe4d4',
                boxShadow: 'inset 0 0 14px rgba(40,18,6,0.35)',
              }}
            >
              <div
                ref={lensInnerRef}
                className="w-full h-full relative"
                style={{ transformOrigin: 'center center' }}
              >
                <div
                  ref={lensImgRef}
                  className="absolute top-0 left-0"
                  style={{
                    width: BOOK_W * ZOOM,
                    height: BOOK_H * ZOOM,
                    backgroundImage: `url(${current.inkImg})`,
                    backgroundSize: '100% 100%',
                    backgroundRepeat: 'no-repeat',
                  }}
                />
              </div>
              {/* Glass glare overlay */}
              <div
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{
                  background:
                    'radial-gradient(60% 55% at 34% 28%, rgba(255,255,255,0.38), transparent 60%), radial-gradient(circle, transparent 62%, rgba(60,30,10,0.28))',
                }}
              />
            </div>

            {/* Brass magnifier rim sprite */}
            <div className="relative" style={spriteStyle('magnifier')} />
          </div>
        )}
      </div>
    </div>
  );
}
