import React, { useState, useEffect } from 'react';
import { Package } from 'lucide-react';

// In-memory cache for images already loaded in this session to prevent repeated shimmers
const loadedImageUrls = new Set<string>();

interface ProductThumbnailProps {
  src?: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  fallbackIconClassName?: string;
  size?: 'sm' | 'md' | 'lg' | 'full';
}

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  containerClassName = '',
  fallbackIconClassName = 'w-8 h-8 text-slate-300 dark:text-slate-600',
  size = 'md',
}) => {
  const cleanSrc = (src || '').trim();
  const isCached = cleanSrc ? loadedImageUrls.has(cleanSrc) : false;

  const [isLoading, setIsLoading] = useState(!isCached && Boolean(cleanSrc));
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (!cleanSrc) {
      setIsLoading(false);
      setHasError(false);
      return;
    }

    if (loadedImageUrls.has(cleanSrc)) {
      setIsLoading(false);
      setHasError(false);
      return;
    }

    setIsLoading(true);
    setHasError(false);

    // Preload image in memory for faster render
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.src = cleanSrc;

    img.onload = () => {
      loadedImageUrls.add(cleanSrc);
      setIsLoading(false);
      setHasError(false);
    };

    img.onerror = () => {
      setIsLoading(false);
      setHasError(true);
    };

    return () => {
      img.onload = null;
      img.onerror = null;
    };
  }, [cleanSrc]);

  if (!cleanSrc || hasError) {
    return (
      <div
        className={`w-full h-full flex items-center justify-center bg-slate-100/90 dark:bg-slate-800/60 ${containerClassName}`}
        title={alt}
      >
        <Package className={fallbackIconClassName} />
      </div>
    );
  }

  return (
    <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${containerClassName}`}>
      {/* Shimmer skeleton while downloading */}
      {isLoading && (
        <div className="absolute inset-0 bg-slate-200/80 dark:bg-slate-700/60 animate-pulse flex items-center justify-center z-10">
          <div className="w-5 h-5 border-2 border-emerald-500/40 border-t-emerald-600 rounded-full animate-spin" />
        </div>
      )}

      {/* Actual image with smooth fade-in */}
      <img
        src={cleanSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => {
          loadedImageUrls.add(cleanSrc);
          setIsLoading(false);
        }}
        onError={() => {
          setIsLoading(false);
          setHasError(true);
        }}
        className={`${className} transition-opacity duration-300 ${
          isLoading ? 'opacity-0 scale-95' : 'opacity-100 scale-100'
        }`}
      />
    </div>
  );
};
