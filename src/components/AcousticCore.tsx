import { useId } from 'react';
import type { VoiceStatus } from '../hooks/useVoiceAssistant';
import type { ResolvedPerformanceMode } from '../types/jarvis';

interface RoboticCoreProps {
  status: VoiceStatus;
  audioLevel: number;
  size?: 'sm' | 'md' | 'lg' | 'hero' | 'stage';
  performanceMode?: ResolvedPerformanceMode;
  error?: boolean;
  generating?: boolean;
}

const SIZE_MAP = {
  sm: 38,
  md: 72,
  lg: 136,
  hero: 184,
  stage: 268,
} as const;

const RADIAL_BAR_COUNT = 32;

export function AcousticCore({
  status,
  audioLevel,
  size = 'md',
  performanceMode = 'balanced',
  error = false,
  generating = false,
}: RoboticCoreProps) {
  const uid = useId().replace(/:/g, '');
  const dim = SIZE_MAP[size];
  const clamped = Math.min(1, Math.max(0, audioLevel));

  const isLow = performanceMode === 'low';
  const isHigh = performanceMode === 'high';
  const isError = error;
  const isGenerating = !isError && generating;
  const isThinking = !isError && (status === 'thinking' || status === 'transcribing');
  const isListening = !isError && status === 'listening';
  const isSpeaking = !isError && status === 'speaking';
  const isArmed = !isError && status === 'wake-armed';

  const reactiveScale =
    isListening || isSpeaking
      ? 1 + clamped * (isLow ? 0.06 : 0.16)
      : isGenerating
        ? 1.03
        : 1;

  const primaryStroke = isError
    ? '#f43f5e'
    : isSpeaking
      ? '#22d3ee'
      : isListening
        ? '#06b6d4'
        : isGenerating
          ? '#67e8f9'
          : isThinking
            ? '#38bdf8'
            : isArmed
              ? '#0ea5e9'
              : '#22d3ee';

  const secondaryStroke = isError
    ? '#fb7185'
    : isSpeaking || isListening
      ? '#3b82f6'
      : isThinking || isGenerating
        ? '#22d3ee'
        : '#3b82f6';

  const iceHighlight = isError ? '#fecdd3' : '#cffafe';

  const outerRingAnim = isLow
    ? ''
    : isThinking || isGenerating
      ? 'animate-jarvis-cw-fast'
      : isListening || isSpeaking
        ? 'animate-jarvis-cw-med'
        : 'animate-jarvis-cw-slow';

  const midRingAnim = isLow
    ? ''
    : isThinking || isGenerating
      ? 'animate-jarvis-ccw-fast'
      : isListening || isSpeaking
        ? 'animate-jarvis-ccw-med'
        : 'animate-jarvis-ccw-slow';

  const innerRingAnim = isLow
    ? ''
    : isGenerating || isThinking
      ? 'animate-jarvis-cw-med'
      : 'animate-jarvis-ccw-slow';

  const showDetails = size === 'lg' || size === 'hero' || size === 'stage';
  const showStage3D = !isLow && (size === 'hero' || size === 'stage');
  const showRadialWave = showDetails && (isListening || isSpeaking) && !isLow;
  const showParticles = (isHigh || size === 'stage') && showDetails && !isLow;

  const haloColor = isError
    ? 'rgba(244,63,94,0.26)'
    : isSpeaking
      ? 'rgba(34,211,238,0.34)'
      : isListening
        ? 'rgba(6,182,212,0.32)'
        : isGenerating
          ? 'rgba(103,232,249,0.28)'
          : isThinking
            ? 'rgba(56,189,248,0.26)'
            : 'rgba(34,211,238,0.16)';

  const haloSecondary = isError ? 'rgba(225,29,72,0.08)' : 'rgba(59,130,246,0.11)';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0 select-none jarvis-perspective"
      style={{ width: dim, height: dim }}
      aria-hidden="true"
    >
      {/* Multi-layered atmospheric energy halo */}
      {!isLow ? (
        <div
          className="absolute inset-[-12%] rounded-full pointer-events-none transition-transform duration-150"
          style={{
            background: `radial-gradient(circle, ${haloColor} 0%, ${haloSecondary} 40%, rgba(4,7,13,0) 70%)`,
            transform: `scale(${1 + clamped * 0.22})`,
          }}
        />
      ) : null}

      {/* Listening expanding pulse wave */}
      {(isListening || isError) && !isLow && showDetails ? (
        <div
          className={`absolute inset-[8%] rounded-full border pointer-events-none ${
            isError ? 'border-rose-400/55 animate-jarvis-ripple' : 'border-cyan-400/50 animate-jarvis-ripple'
          }`}
        />
      ) : null}

      {/* 3D Tilted Orbital Gyroscope Rings (CSS perspective, compositor-only) */}
      {showStage3D ? (
        <>
          <div
            className={`absolute inset-[2%] rounded-full border pointer-events-none ${
              isThinking || isGenerating ? 'animate-jarvis-orbit-a-fast' : 'animate-jarvis-orbit-a'
            }`}
            style={{
              borderColor: isError ? 'rgba(244,63,94,0.38)' : 'rgba(34,211,238,0.34)',
              borderTopColor: iceHighlight,
              borderWidth: '1.5px',
              boxShadow: isError
                ? '0 0 18px rgba(244,63,94,0.18)'
                : '0 0 18px rgba(34,211,238,0.18)',
            }}
          >
            <span
              className="absolute -top-[3px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: iceHighlight }}
            />
          </div>

          <div
            className={`absolute inset-[10%] rounded-full border border-dashed pointer-events-none ${
              isThinking || isGenerating ? 'animate-jarvis-orbit-b-fast' : 'animate-jarvis-orbit-b'
            }`}
            style={{
              borderColor: isError ? 'rgba(251,113,133,0.32)' : 'rgba(59,130,246,0.38)',
              borderWidth: '1.25px',
            }}
          >
            <span
              className="absolute -bottom-[2.5px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: primaryStroke }}
            />
          </div>

          {size === 'stage' && isHigh ? (
            <div
              className="absolute inset-[-3%] rounded-full border pointer-events-none animate-jarvis-orbit-c"
              style={{
                borderColor: isError ? 'rgba(244,63,94,0.2)' : 'rgba(186,230,253,0.2)',
                borderWidth: '1px',
              }}
            />
          ) : null}
        </>
      ) : null}

      {/* Crisp Calibrated Mechanical SVG Energy Core */}
      <svg
        viewBox="0 0 240 240"
        className="relative w-full h-full overflow-visible"
        role="presentation"
      >
        <defs>
          <radialGradient id={`corePlasma-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={isError ? '#fff1f2' : '#f0fdfa'} stopOpacity="0.98" />
            <stop offset="28%" stopColor={iceHighlight} stopOpacity="0.92" />
            <stop offset="56%" stopColor={primaryStroke} stopOpacity="0.72" />
            <stop offset="100%" stopColor={secondaryStroke} stopOpacity="0.06" />
          </radialGradient>

          <radialGradient id={`coreAbyss-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#081326" stopOpacity="0.9" />
            <stop offset="78%" stopColor="#040812" stopOpacity="0.78" />
            <stop offset="100%" stopColor="#04070d" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`arcBeam-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={primaryStroke} stopOpacity="0" />
            <stop offset="55%" stopColor={primaryStroke} stopOpacity="0.82" />
            <stop offset="100%" stopColor={iceHighlight} stopOpacity="1" />
          </linearGradient>

          <linearGradient id={`ringMetal-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={iceHighlight} stopOpacity="0.82" />
            <stop offset="50%" stopColor={primaryStroke} stopOpacity="0.45" />
            <stop offset="100%" stopColor={secondaryStroke} stopOpacity="0.7" />
          </linearGradient>
        </defs>

        {/* Deep subtle core cavity */}
        {showDetails ? <circle cx="120" cy="120" r="98" fill={`url(#coreAbyss-${uid})`} /> : null}

        {/* Outer Static Precision Bearing Track */}
        <circle
          cx="120"
          cy="120"
          r="109"
          fill="none"
          stroke={secondaryStroke}
          strokeWidth={showDetails ? '1' : '1.8'}
          strokeOpacity="0.24"
        />

        {/* Subtle outer crosshair indices */}
        {showDetails ? (
          <g stroke={primaryStroke} strokeOpacity="0.34" strokeWidth="1.2">
            <line x1="120" y1="5" x2="120" y2="16" />
            <line x1="120" y1="224" x2="120" y2="235" />
            <line x1="5" y1="120" x2="16" y2="120" />
            <line x1="224" y1="120" x2="235" y2="120" />
          </g>
        ) : null}

        {/* Layer 1: Outer Segmented Mechanical Ring (CW) */}
        <g className={outerRingAnim} style={{ transformOrigin: '120px 120px' }}>
          <circle
            cx="120"
            cy="120"
            r="99"
            fill="none"
            stroke={`url(#ringMetal-${uid})`}
            strokeWidth={showDetails ? '2.4' : '4'}
            strokeDasharray={isThinking || isGenerating ? '22 10 8 10' : '54 18 16 18'}
            strokeLinecap="round"
            strokeOpacity={status === 'idle' && !isGenerating && !isError ? 0.62 : 0.94}
          />
          {showDetails ? (
            <>
              <circle cx="120" cy="21" r="2.8" fill={iceHighlight} />
              <circle cx="120" cy="219" r="2.4" fill={primaryStroke} />
              <circle cx="21" cy="120" r="2" fill={secondaryStroke} opacity="0.85" />
              <circle cx="219" cy="120" r="2.2" fill={iceHighlight} opacity="0.85" />
            </>
          ) : null}
        </g>

        {/* Layer 2: Calibrated Micro-Tick Ring */}
        {showDetails ? (
          <g className={midRingAnim} style={{ transformOrigin: '120px 120px' }}>
            <circle
              cx="120"
              cy="120"
              r="87"
              fill="none"
              stroke={primaryStroke}
              strokeWidth="4.5"
              strokeDasharray="1.6 7.5"
              strokeOpacity={isListening || isSpeaking || isGenerating ? 0.58 : 0.28}
            />
          </g>
        ) : null}

        {/* Layer 3: Counter-Rotating Stator & Arc Brackets (CCW) */}
        <g className={midRingAnim} style={{ transformOrigin: '120px 120px' }}>
          <circle
            cx="120"
            cy="120"
            r="78"
            fill="none"
            stroke={secondaryStroke}
            strokeWidth={showDetails ? '1.8' : '3.2'}
            strokeDasharray="34 16 10 16"
            strokeLinecap="round"
            strokeOpacity={status === 'idle' && !isGenerating ? 0.48 : 0.85}
          />
          {showDetails ? (
            <path
              d="M 120 34 L 124 41 L 116 41 Z M 120 206 L 124 199 L 116 199 Z M 34 120 L 41 116 L 41 124 Z M 206 120 L 199 116 L 199 124 Z"
              fill={primaryStroke}
              opacity="0.82"
            />
          ) : null}
        </g>

        {/* Layer 4: Twin Rotating Energy Scanner Beams */}
        {!isLow && showDetails ? (
          <g
            className={
              isThinking || isGenerating ? 'animate-jarvis-cw-fast' : 'animate-jarvis-cw-med'
            }
            style={{ transformOrigin: '120px 120px' }}
          >
            <path
              d="M 120 56 A 64 64 0 0 1 178 96"
              fill="none"
              stroke={`url(#arcBeam-${uid})`}
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M 120 184 A 64 64 0 0 1 62 144"
              fill="none"
              stroke={`url(#arcBeam-${uid})`}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeOpacity="0.72"
            />
          </g>
        ) : null}

        {/* Radial Live Audio Waveform Bars (Listening / Speaking) */}
        {showRadialWave ? (
          <g>
            {Array.from({ length: RADIAL_BAR_COUNT }).map((_, i) => {
              const angle = (i / RADIAL_BAR_COUNT) * Math.PI * 2;
              const harmonic = 0.42 + 0.58 * Math.abs(Math.sin(i * 1.45 + clamped * 6.2));
              const len = 6 + clamped * harmonic * 20;
              const r1 = 56;
              const r2 = r1 + len;
              const x1 = 120 + Math.cos(angle) * r1;
              const y1 = 120 + Math.sin(angle) * r1;
              const x2 = 120 + Math.cos(angle) * r2;
              const y2 = 120 + Math.sin(angle) * r2;
              return (
                <line
                  key={i}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={i % 2 === 0 ? primaryStroke : iceHighlight}
                  strokeWidth={size === 'stage' ? '2.2' : '1.8'}
                  strokeLinecap="round"
                  strokeOpacity={0.5 + clamped * 0.45}
                />
              );
            })}
          </g>
        ) : null}

        {/* Layer 5: Inner Hexagonal Mechanical Aperture */}
        <g className={innerRingAnim} style={{ transformOrigin: '120px 120px' }}>
          {showDetails ? (
            <polygon
              points="120,68 165,94 165,146 120,172 75,146 75,94"
              fill="none"
              stroke={primaryStroke}
              strokeWidth="1"
              strokeOpacity="0.32"
            />
          ) : null}
          <circle
            cx="120"
            cy="120"
            r="52"
            fill="none"
            stroke={primaryStroke}
            strokeWidth={isListening || isSpeaking ? '2.4' : '1.5'}
            strokeDasharray="6 6"
            strokeOpacity={isListening || isSpeaking ? 0.9 : 0.48}
            style={{
              transform: `scale(${reactiveScale})`,
              transformOrigin: '120px 120px',
              transition: isLow ? 'none' : 'transform 90ms linear',
            }}
          />
        </g>

        {/* Holographic Orbital Particles */}
        {showParticles ? (
          <g className="animate-jarvis-ccw-slow" style={{ transformOrigin: '120px 120px' }}>
            <circle cx="182" cy="70" r="2.2" fill={iceHighlight} opacity="0.92" />
            <circle cx="58" cy="172" r="2" fill={secondaryStroke} opacity="0.88" />
            <circle cx="192" cy="158" r="1.6" fill={primaryStroke} opacity="0.78" />
            <circle cx="64" cy="68" r="1.5" fill={iceHighlight} opacity="0.72" />
            <circle cx="136" cy="28" r="1.6" fill={primaryStroke} opacity="0.8" />
          </g>
        ) : null}

        {/* Central Pulsating Energy Core */}
        <g
          className={
            isError
              ? 'animate-jarvis-error-pulse'
              : !isLow && status === 'idle' && !isGenerating
                ? 'animate-jarvis-breathe'
                : ''
          }
          style={{
            transform: `scale(${isListening || isSpeaking ? 1 + clamped * 0.16 : 1})`,
            transformOrigin: '120px 120px',
          }}
        >
          <circle
            cx="120"
            cy="120"
            r="39"
            fill="none"
            stroke={primaryStroke}
            strokeWidth="1.2"
            strokeDasharray="3 4"
            strokeOpacity="0.62"
          />
          <circle cx="120" cy="120" r="34" fill={`url(#corePlasma-${uid})`} />
          <circle
            cx="120"
            cy="120"
            r={isListening || isSpeaking ? 14 + clamped * 5 : 14}
            fill={isError ? '#ffe4e6' : '#f0fdfa'}
            opacity="0.96"
          />
        </g>
      </svg>
    </div>
  );
}

export const RoboticCore = AcousticCore;

interface VoiceWaveformProps {
  active: boolean;
  audioLevel: number;
  speaking?: boolean;
  performanceMode?: ResolvedPerformanceMode;
}

export function VoiceWaveform({
  active,
  audioLevel,
  speaking = false,
  performanceMode = 'balanced',
}: VoiceWaveformProps) {
  const weights = [0.38, 0.72, 1.0, 0.65, 0.94, 0.52, 0.82, 0.44];
  const color = speaking ? 'bg-cyan-400' : 'bg-sky-400';

  if (!active) return null;

  return (
    <div className="inline-flex items-center gap-[3px] h-5 px-1.5" aria-hidden="true">
      {weights.map((w, idx) => {
        const lvl = performanceMode === 'low' ? 0.55 : Math.max(0.24, Math.min(1, audioLevel * 1.3));
        const heightPct = Math.round(24 + w * lvl * 76);
        return (
          <span
            key={idx}
            className={`w-[2px] rounded-full ${color} transition-all duration-100`}
            style={{
              height: `${heightPct}%`,
            }}
          />
        );
      })}
    </div>
  );
}

interface RoboticCoreBackdropProps {
  status: VoiceStatus;
  audioLevel: number;
  performanceMode?: ResolvedPerformanceMode;
  subtle?: boolean;
  error?: boolean;
}

export function RoboticCoreBackdrop({
  status,
  audioLevel,
  performanceMode = 'balanced',
  subtle = false,
  error = false,
}: RoboticCoreBackdropProps) {
  const uid = useId().replace(/:/g, '');
  const isLow = performanceMode === 'low';
  const isHigh = performanceMode === 'high';
  const clamped = Math.min(1, Math.max(0, audioLevel));

  const isThinking = status === 'thinking' || status === 'transcribing';
  const isActive = status === 'listening' || status === 'speaking';

  const outerAnim = isLow
    ? ''
    : isThinking
      ? 'animate-jarvis-ccw-slow'
      : 'animate-jarvis-backdrop-ccw';
  const midAnim = isLow
    ? ''
    : isThinking || isActive
      ? 'animate-jarvis-cw-slow'
      : 'animate-jarvis-backdrop-cw';
  const innerAnim = isLow ? '' : 'animate-jarvis-ccw-slow';

  const coreScale = isActive ? 1 + clamped * (isLow ? 0.04 : 0.1) : 1;
  const strokePrimary = error ? '#f43f5e' : '#22d3ee';
  const strokeBlue = error ? '#fb7185' : '#3b82f6';

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden select-none flex items-center justify-center z-0"
      aria-hidden="true"
    >
      {/* Ultra-fine spatial coordinate dot lattice */}
      <div
        className="absolute inset-0 opacity-[0.04] dark:opacity-[0.065]"
        style={{
          backgroundImage:
            'radial-gradient(circle at center, rgba(34,211,238,0.45) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Deep ambient obsidian-navy-cyan vignette glow */}
      {!isLow ? (
        <div
          className="absolute w-[min(95vw,860px)] h-[min(95vw,860px)] rounded-full transition-transform duration-300"
          style={{
            background: error
              ? 'radial-gradient(circle, rgba(244,63,94,0.16) 0%, rgba(15,23,42,0.06) 44%, rgba(4,7,13,0) 72%)'
              : isActive
                ? 'radial-gradient(circle, rgba(34,211,238,0.2) 0%, rgba(59,130,246,0.08) 44%, rgba(4,7,13,0) 72%)'
                : isThinking
                  ? 'radial-gradient(circle, rgba(56,189,248,0.18) 0%, rgba(6,182,212,0.07) 44%, rgba(4,7,13,0) 72%)'
                  : 'radial-gradient(circle, rgba(34,211,238,0.12) 0%, rgba(59,130,246,0.04) 48%, rgba(4,7,13,0) 74%)',
            transform: `scale(${1 + clamped * 0.14})`,
          }}
        />
      ) : null}

      {/* Architectural rotating horizon geometry */}
      <svg
        viewBox="0 0 640 640"
        className={`w-[min(90vw,740px)] h-[min(90vw,740px)] transition-opacity duration-300 ${
          subtle ? 'opacity-25 dark:opacity-35' : 'opacity-45 dark:opacity-55'
        }`}
        role="presentation"
      >
        <defs>
          <radialGradient id={`bgCoreGlow-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={error ? '#fecdd3' : '#cffafe'} stopOpacity="0.42" />
            <stop offset="35%" stopColor={strokePrimary} stopOpacity="0.2" />
            <stop offset="75%" stopColor={strokeBlue} stopOpacity="0.06" />
            <stop offset="100%" stopColor="#04070d" stopOpacity="0" />
          </radialGradient>

          <linearGradient id={`bgArcGrad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={strokePrimary} stopOpacity="0" />
            <stop offset="60%" stopColor={strokePrimary} stopOpacity="0.58" />
            <stop offset="100%" stopColor="#cffafe" stopOpacity="0.88" />
          </linearGradient>
        </defs>

        <g stroke={strokePrimary} strokeOpacity="0.2" strokeWidth="1">
          <line x1="320" y1="16" x2="320" y2="54" />
          <line x1="320" y1="586" x2="320" y2="624" />
          <line x1="16" y1="320" x2="54" y2="320" />
          <line x1="586" y1="320" x2="624" y2="320" />
          <circle cx="320" cy="320" r="298" fill="none" strokeDasharray="2 14" />
        </g>

        <g className={outerAnim} style={{ transformOrigin: '320px 320px' }}>
          <circle
            cx="320"
            cy="320"
            r="272"
            fill="none"
            stroke={strokePrimary}
            strokeWidth="1.2"
            strokeDasharray="68 20 22 20 8 20"
            strokeOpacity="0.28"
          />
          <circle
            cx="320"
            cy="320"
            r="252"
            fill="none"
            stroke={strokeBlue}
            strokeWidth="2.8"
            strokeDasharray="96 54 34 54"
            strokeLinecap="round"
            strokeOpacity="0.26"
          />
        </g>

        <g className={midAnim} style={{ transformOrigin: '320px 320px' }}>
          <circle
            cx="320"
            cy="320"
            r="214"
            fill="none"
            stroke={strokePrimary}
            strokeWidth="1.2"
            strokeDasharray="16 12 4 12"
            strokeOpacity="0.34"
          />
          <path
            d="M 320 118 A 202 202 0 0 1 512 256"
            fill="none"
            stroke={`url(#bgArcGrad-${uid})`}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M 320 522 A 202 202 0 0 1 128 384"
            fill="none"
            stroke={`url(#bgArcGrad-${uid})`}
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>

        <g className={innerAnim} style={{ transformOrigin: '320px 320px' }}>
          <circle
            cx="320"
            cy="320"
            r="160"
            fill="none"
            stroke={strokePrimary}
            strokeWidth="1.6"
            strokeDasharray="30 16 10 16"
            strokeOpacity="0.35"
          />
          <polygon
            points="320,174 446,247 446,393 320,466 194,393 194,247"
            fill="none"
            stroke={strokePrimary}
            strokeWidth="0.9"
            strokeOpacity="0.18"
          />
          {isHigh ? (
            <>
              <circle cx="446" cy="247" r="2.6" fill="#cffafe" opacity="0.72" />
              <circle cx="194" cy="393" r="2.6" fill="#38bdf8" opacity="0.72" />
            </>
          ) : null}
        </g>

        <g
          style={{
            transform: `scale(${coreScale})`,
            transformOrigin: '320px 320px',
            transition: isLow ? 'none' : 'transform 120ms linear',
          }}
        >
          <circle
            cx="320"
            cy="320"
            r="108"
            fill="none"
            stroke={strokeBlue}
            strokeWidth="1"
            strokeDasharray="4 7"
            strokeOpacity="0.38"
          />
          <circle cx="320" cy="320" r="98" fill={`url(#bgCoreGlow-${uid})`} />
        </g>
      </svg>

      {/* Subtle horizontal holographic scan line on High tier */}
      {!isLow && !subtle && isHigh ? (
        <div
          className="absolute inset-x-0 top-1/2 h-px pointer-events-none animate-jarvis-scan"
          style={{
            background: error
              ? 'linear-gradient(90deg, transparent 0%, rgba(244,63,94,0.32) 50%, transparent 100%)'
              : 'linear-gradient(90deg, transparent 0%, rgba(34,211,238,0.28) 50%, transparent 100%)',
          }}
        />
      ) : null}

      {/* Measured contrast veil so text remains effortlessly legible */}
      <div className="absolute inset-0 bg-[#f4f7fb]/45 dark:bg-[#04070d]/42" />
    </div>
  );
}
