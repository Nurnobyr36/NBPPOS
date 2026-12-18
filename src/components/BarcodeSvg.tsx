import React from 'react';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  showText?: boolean;
  className?: string;
}

// Standard ISO/IEC 15417 Code 128 symbol patterns (values 0..106)
// Even indices = bar width (modules), odd indices = space width (modules)
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312',
  '132212', '221213', '221312', '231212', '112232', '122132', '122231', '113222',
  '123122', '123221', '223211', '221132', '221231', '213212', '223112', '312131',
  '311222', '321122', '321221', '312212', '322112', '322211', '212123', '212321',
  '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121',
  '313121', '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111', '111224',
  '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114',
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112',
  '421211', '212141', '214121', '412121', '111143', '111341', '131141', '114113',
  '114311', '411113', '411311', '113141', '114131', '311141', '411131', '211412',
  '211214', '211232', '2331112',
];

const START_B_CODE = 104;
const STOP_CODE = 106;

interface BarSegment {
  width: number;
  isSpace: boolean;
}

function encodeCode128B(rawValue: string): BarSegment[] {
  const input = (rawValue || 'INVOICE').trim() || 'INVOICE';
  const codes: number[] = [START_B_CODE];
  let checksum = START_B_CODE;

  for (let i = 0; i < input.length; i++) {
    const charCode = input.charCodeAt(i);
    // Code 128B supports ASCII 32..126; fallback unsupported characters to space (0)
    const symbolValue = charCode >= 32 && charCode <= 126 ? charCode - 32 : 0;
    codes.push(symbolValue);
    checksum += symbolValue * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const segments: BarSegment[] = [{ width: 10, isSpace: true }];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      segments.push({
        width: Number(pattern[j]),
        isSpace: j % 2 === 1,
      });
    }
  }

  segments.push({ width: 10, isSpace: true });
  return segments;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  height = 42,
  showText = true,
  className = '',
}) => {
  const bars = encodeCode128B(value);
  const totalWidth = bars.reduce((acc, bar) => acc + bar.width, 0);

  let currentX = 0;

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        className="w-full max-w-[260px] h-10 overflow-visible"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Barcode ${value}`}
      >
        {bars.map((bar, idx) => {
          const x = currentX;
          currentX += bar.width;
          if (bar.isSpace) return null;
          return (
            <rect
              key={idx}
              x={x}
              y={0}
              width={bar.width}
              height={height}
              fill="currentColor"
            />
          );
        })}
      </svg>
      {showText && (
        <span className="font-mono text-[10px] tracking-widest text-slate-600 dark:text-slate-400 mt-1 font-semibold uppercase">
          {value}
        </span>
      )}
    </div>
  );
};
