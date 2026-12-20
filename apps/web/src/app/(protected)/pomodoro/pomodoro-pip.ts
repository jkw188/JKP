'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

type DocumentPictureInPicture = {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>;
  window: Window | null;
};

declare global {
  interface Window { documentPictureInPicture?: DocumentPictureInPicture }
}

/** What the floating clock shows; the video fallback can only paint these, not interactive controls. */
export type PipSnapshot = { title: string; time: string; detail: string; ratio?: number };
/**
 * `document`: Chrome/Edge 116+ open a real always-on-top window that renders React (with buttons).
 * `video`: other browsers with video PiP (e.g. Safari) get a canvas painted into a floating video.
 */
export type PipMode = 'document' | 'video';

const noopSubscribe = () => () => {};

function detectMode(): PipMode | null {
  if (window.documentPictureInPicture) return 'document';
  const canCapture = typeof HTMLCanvasElement.prototype.captureStream === 'function';
  return document.pictureInPictureEnabled && canCapture ? 'video' : null;
}

function copyStyles(target: Document) {
  target.documentElement.lang = document.documentElement.lang;
  target.documentElement.className = document.documentElement.className;
  target.body.className = document.body.className;
  target.body.style.margin = '0';
  target.body.style.background = '#11203a';
  target.body.style.color = '#effaff';
  target.body.style.overflow = 'hidden';
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.href) {
      const link = target.createElement('link');
      link.rel = 'stylesheet';
      link.href = sheet.href;
      target.head.append(link);
    } else {
      const style = target.createElement('style');
      style.textContent = Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
      target.head.append(style);
    }
  }
}

function paint(canvas: HTMLCanvasElement, { title, time, detail, ratio = 1 }: PipSnapshot,
  wallpaper?: HTMLImageElement, motionTime?: number) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.fillStyle = '#11203a';
  context.fillRect(0, 0, width, height);
  if (wallpaper?.naturalWidth) {
    const scale = Math.max(width / wallpaper.naturalWidth, height / wallpaper.naturalHeight);
    const imageWidth = wallpaper.naturalWidth * scale;
    const imageHeight = wallpaper.naturalHeight * scale;
    context.drawImage(wallpaper, (width - imageWidth) / 2, (height - imageHeight) * .54, imageWidth, imageHeight);
  }
  const shade = context.createLinearGradient(0, 0, 0, height);
  shade.addColorStop(0, '#081834aa');
  shade.addColorStop(.42, '#10214366');
  shade.addColorStop(1, '#07162dcc');
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);
  if (motionTime !== undefined) {
    context.save();
    context.fillStyle = '#d3faff';
    context.shadowColor = '#4acbff';
    context.shadowBlur = 9;
    for (let i = 0; i < 26; i++) {
      const phase = ((motionTime + i * 670) % 8000) / 8000;
      context.globalAlpha = .85 * Math.sin(phase * Math.PI);
      context.beginPath();
      context.arc(((i * 37) % 97) * width / 100 + phase * 10, (((i * 23) % 87) + 12) * height / 100 - phase * 42, 1.5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.shadowColor = '#00122f';
  context.shadowBlur = 12;
  context.fillStyle = '#72e5ff';
  context.font = '700 22px system-ui, sans-serif';
  context.fillText(title, width / 2, 48);
  context.fillStyle = '#f1f5fb';
  context.font = '700 98px ui-monospace, SFMono-Regular, Menlo, monospace';
  context.fillText(time, width / 2, 152);
  if (detail) {
    context.fillStyle = '#dcf5ff';
    context.font = '600 22px system-ui, sans-serif';
    context.fillText(detail, width / 2, 224);
  }
  context.shadowBlur = 0;
  context.fillStyle = '#bce8ff33';
  context.fillRect(0, height - 7, width, 7);
  context.fillStyle = '#64c5eb';
  context.fillRect(0, height - 7, width * Math.max(0, Math.min(1, ratio)), 7);
}

export function usePomodoroPip(snapshot: PipSnapshot, onUserClose?: () => void) {
  const mode = useSyncExternalStore(noopSubscribe, detectMode, () => null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const pipWindow = useRef<Window | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const wallpaper = useRef<HTMLImageElement | undefined>(undefined);
  const opening = useRef(false);
  const closingProgrammatically = useRef(false);
  const latest = useRef(snapshot);
  latest.current = snapshot;
  const onUserCloseRef = useRef(onUserClose);
  onUserCloseRef.current = onUserClose;

  const open = useCallback(async () => {
    if (opening.current) return;
    if (mode === 'document' && window.documentPictureInPicture) {
      if (pipWindow.current) return pipWindow.current.focus();
      opening.current = true;
      try {
        const win = await window.documentPictureInPicture.requestWindow({ width: 384, height: 232 });
        copyStyles(win.document);
        win.document.title = 'Pomodoro · JiKang';
        win.addEventListener('pagehide', () => {
          pipWindow.current = null;
          setContainer(null);
          if (!closingProgrammatically.current) onUserCloseRef.current?.();
          closingProgrammatically.current = false;
        });
        pipWindow.current = win;
        setContainer(win.document.body);
      } finally {
        opening.current = false;
      }
      return;
    }
    if (mode !== 'video') return;
    opening.current = true;
    try {
      if (!canvas.current) {
        canvas.current = document.createElement('canvas');
        canvas.current.width = 480;
        canvas.current.height = 270;
        wallpaper.current = new Image();
        wallpaper.current.src = '/images/jkp-wallpaper-indigo.jpg';
      }
      if (!video.current) {
        const element = document.createElement('video');
        element.muted = true;
        element.playsInline = true;
        // Some browsers refuse PiP for detached or invisible-by-display videos.
        element.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;right:0';
        element.addEventListener('leavepictureinpicture', () => {
          setVideoOpen(false);
          if (!closingProgrammatically.current) onUserCloseRef.current?.();
          closingProgrammatically.current = false;
        });
        document.body.append(element);
        element.srcObject = canvas.current.captureStream();
        video.current = element;
      }
      paint(canvas.current, latest.current, wallpaper.current);
      await video.current.play();
      await video.current.requestPictureInPicture();
      setVideoOpen(true);
    } finally {
      opening.current = false;
    }
  }, [mode]);

  const close = useCallback(() => {
    closingProgrammatically.current = true;
    pipWindow.current?.close();
    if (document.pictureInPictureElement) void document.exitPictureInPicture();
  }, []);

  useEffect(() => {
    const surface = canvas.current;
    if (!videoOpen || !surface) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const draw = () => paint(surface, latest.current, wallpaper.current, reducedMotion.matches ? undefined : performance.now());
    draw();
    const interval = window.setInterval(draw, 100);
    return () => window.clearInterval(interval);
  }, [videoOpen]);

  useEffect(() => () => {
    pipWindow.current?.close();
    if (video.current?.srcObject instanceof MediaStream) video.current.srcObject.getTracks().forEach(track => track.stop());
    video.current?.remove();
  }, []);

  return { mode, open, close, isOpen: Boolean(container) || videoOpen, container };
}
