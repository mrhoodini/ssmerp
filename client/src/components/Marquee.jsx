import { useEffect, useRef, useState } from 'react';

// Teks yang terlalu panjang untuk tempatnya bergeser pelan bolak-balik supaya terbaca seluruhnya
// (kalau muat, diam saja). Orang yang memilih "kurangi gerakan" melihat titik-titik (...) biasa.
export default function Marquee({ children, className = '' }) {
  const box = useRef(null);
  const inner = useRef(null);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    const measure = () => {
      if (!box.current || !inner.current) return;
      const diff = inner.current.scrollWidth - box.current.clientWidth;
      setShift(diff > 4 ? diff : 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [children]);

  return (
    <span ref={box} className={`marquee ${shift ? 'marquee-on' : ''} ${className}`}>
      <span
        ref={inner}
        className="marquee-in"
        style={shift ? { '--mq-shift': `-${shift}px`, '--mq-dur': `${Math.max(4, shift / 22 + 3)}s` } : undefined}
      >{children}</span>
    </span>
  );
}
