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
export type PipSnapshot = { title: string; time: string; detail: string };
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
  target.documentElement.className = document.documentElement.className;
  target.body.className = document.body.className;
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = target.createElement('style');
      style.textContent = Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
      target.head.append(style);
    } catch {
      // Cross-origin sheets cannot be read; let the PiP document load them itself.
      if (!sheet.href) continue;
      const link = target.createElement('link');
      link.rel = 'stylesheet';
      link.href = sheet.href;
      target.head.append(link);
    }
  }
}

function paint(canvas: HTMLCanvasElement, { title, time, detail }: PipSnapshot) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { width, height } = canvas;
  context.fillStyle = '#f0fdfa';
  context.fillRect(0, 0, width, height);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#115e59';
  context.font = '600 30px system-ui, sans-serif';
  context.fillText(title, width / 2, 50);
  context.fillStyle = '#134e4a';
  context.font = '700 112px ui-monospace, SFMono-Regular, Menlo, monospace';
  context.fillText(time, width / 2, height / 2 + 6);
  context.fillStyle = '#475569';
  context.font = '24px system-ui, sans-serif';
  context.fillText(detail, width / 2, height - 42);
}

export function usePomodoroPip(snapshot: PipSnapshot, onUserClose?: () => void) {
  const mode = useSyncExternalStore(noopSubscribe, detectMode, () => null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const pipWindow = useRef<Window | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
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
        const win = await window.documentPictureInPicture.requestWindow({ width: 320, height: 220 });
        copyStyles(win.document);
        win.document.title = 'Pomodoro';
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
      paint(canvas.current, latest.current);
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

  const { title, time, detail } = snapshot;
  useEffect(() => {
    if (videoOpen && canvas.current) paint(canvas.current, { title, time, detail });
  }, [videoOpen, title, time, detail]);

  useEffect(() => () => {
    pipWindow.current?.close();
    video.current?.remove();
  }, []);

  return { mode, open, close, isOpen: Boolean(container) || videoOpen, container };
}
