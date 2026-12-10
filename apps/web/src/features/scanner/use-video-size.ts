import { useEffect, useState, type RefObject } from 'react';

export interface VideoSize {
  width: number;
  height: number;
}

/**
 * The size of the picture a `<video>` is really showing. It is read from the element, not from the camera settings:
 * on an iPhone the settings can still describe the sensor's landscape shape while the picture is already upright.
 */
export function useVideoSize(
  videoRef: RefObject<HTMLVideoElement | null>,
  active: boolean,
): VideoSize | null {
  const [size, setSize] = useState<VideoSize | null>(null);
  useEffect(() => {
    const video = videoRef.current;
    if (!active || !video) {
      setSize(null);
      return;
    }
    const read = (): void => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setSize((previous) =>
          previous?.width === video.videoWidth && previous.height === video.videoHeight
            ? previous
            : { width: video.videoWidth, height: video.videoHeight },
        );
      }
    };
    read();
    video.addEventListener('loadedmetadata', read);
    video.addEventListener('resize', read);
    return () => {
      video.removeEventListener('loadedmetadata', read);
      video.removeEventListener('resize', read);
    };
  }, [videoRef, active]);
  return size;
}
