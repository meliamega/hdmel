import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  displayValue?: boolean;
  fontSize?: number;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 42,
  width = 1.6,
  displayValue = true,
  fontSize = 11,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || !value.trim()) return;

    try {
      JsBarcode(el, value.trim(), {
        format: 'CODE128',
        width,
        height,
        displayValue,
        fontSize,
        font: 'JetBrains Mono, monospace',
        margin: 4,
        background: 'transparent',
        lineColor: '#0f172a',
      });
    } catch {
      // Fallback if unsupported character appears
      el.innerHTML = '';
    }
  }, [value, height, width, displayValue, fontSize]);

  if (!value.trim()) return null;

  return <svg ref={svgRef} className={className} aria-label={`Barcode ${value}`} />;
}
