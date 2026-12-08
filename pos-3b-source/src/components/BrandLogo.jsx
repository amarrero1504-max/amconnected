import React, { useEffect, useState } from 'react';
import {
  EVENTO_BRANDING,
  PLACEHOLDER_LOGO,
  leerLogoUrl,
} from '../lib/branding.js';

export default function BrandLogo({
  alt = '',
  style,
  className,
  maxHeight = 120,
}) {
  const [src, setSrc] = useState(leerLogoUrl);
  const [fallo, setFallo] = useState(false);

  useEffect(() => {
    const sync = () => {
      setSrc(leerLogoUrl());
      setFallo(false);
    };
    sync();
    window.addEventListener(EVENTO_BRANDING, sync);
    return () => window.removeEventListener(EVENTO_BRANDING, sync);
  }, []);

  if (!src || fallo) {
    return (
      <div
        className={className}
        role="img"
        aria-label={alt || PLACEHOLDER_LOGO}
        style={{
          maxHeight,
          minHeight: Math.min(72, maxHeight),
          width: '100%',
          maxWidth: 180,
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
          padding: '0.65rem 0.5rem',
          border: '2px dashed #9aa4b2',
          borderRadius: 12,
          background: 'rgba(255,255,255,0.55)',
          color: '#5b6573',
          fontSize: 13,
          fontWeight: 700,
          letterSpacing: '0.02em',
          lineHeight: 1.25,
          ...style,
        }}
      >
        {PLACEHOLDER_LOGO}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={{
        maxHeight,
        width: 'auto',
        height: 'auto',
        objectFit: 'contain',
        ...style,
      }}
      onError={() => setFallo(true)}
    />
  );
}
