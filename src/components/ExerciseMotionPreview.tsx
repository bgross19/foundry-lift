import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

interface Props {
  posterSrc: string;
  motionSrc?: string | null;
  alt: string;
  caption: string;
}

export function ExerciseMotionPreview({
  posterSrc,
  motionSrc = null,
  alt,
  caption,
}: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    setVideoError(false);
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setReducedMotion(prefersReduced);
    setIsPlaying(!prefersReduced);
  }, [motionSrc, posterSrc]);

  const showVideo = Boolean(motionSrc) && !videoError;

  const handleTogglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      setIsPlaying(true);
      void video.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  return (
    <figure className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[#F4F6FA]">
      <div className="relative">
        {showVideo && motionSrc ? (
          <>
            <video
              ref={videoRef}
              src={motionSrc}
              poster={posterSrc}
              autoPlay={!reducedMotion}
              loop
              muted
              playsInline
              preload="metadata"
              aria-label={alt}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() => setVideoError(true)}
              className="w-full aspect-[3/2] object-cover block"
            />
            <button
              type="button"
              onClick={handleTogglePlayback}
              className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-xs hover:bg-slate-900/90 transition"
              aria-label={isPlaying ? 'Pause movement loop' : 'Play movement loop'}
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3 w-3" />
                  <span>Motion · Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3 w-3" />
                  <span>Paused · Play</span>
                </>
              )}
            </button>
          </>
        ) : (
          <img
            src={posterSrc}
            alt={alt}
            loading="lazy"
            className="w-full aspect-[3/2] object-cover block"
          />
        )}
      </div>
      <figcaption className="px-3 py-1.5 text-[11px] text-slate-600 bg-[#F4F6FA] border-t border-slate-200/70">
        {caption}
      </figcaption>
    </figure>
  );
}
