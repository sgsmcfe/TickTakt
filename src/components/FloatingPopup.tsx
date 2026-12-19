import React, { useEffect, useState } from 'react';

interface FloatingPopupProps {
  id?: string;
  title: React.ReactNode;
  onClose: () => void;
  defaultPos?: { x: number; y: number };
  defaultSize?: { w: number; h?: number };
  minSize?: { w: number; h: number };
  className?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export const FloatingPopup: React.FC<FloatingPopupProps> = ({
  id,
  title,
  onClose,
  defaultPos = { x: 80, y: 72 },
  defaultSize = { w: 460 },
  minSize = { w: 300, h: 180 },
  className = '',
  headerActions,
  children,
}) => {
  const clampPos = (x: number, y: number, w: number) => {
    const maxX = Math.max(12, (window.innerWidth || 1280) - Math.min(w, window.innerWidth - 24));
    const maxY = Math.max(12, (window.innerHeight || 720) - 80);
    return { x: Math.min(maxX, Math.max(8, x)), y: Math.min(maxY, Math.max(8, y)) };
  };

  const [pos, setPos] = useState(() => clampPos(defaultPos.x, defaultPos.y, defaultSize.w));
  const [size, setSize] = useState<{ w: number; h?: number }>(defaultSize);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const startDrag = (e: React.MouseEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, input, select')) return;
    e.preventDefault();
    const ox = e.clientX - pos.x;
    const oy = e.clientY - pos.y;
    const onMove = (m: MouseEvent) => setPos(clampPos(m.clientX - ox, m.clientY - oy, size.w));
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startResize = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const el = (e.currentTarget as HTMLElement).closest('.floating-popup') as HTMLElement | null;
    const rect = el?.getBoundingClientRect();
    const startW = size.w || rect?.width || 460;
    const startH = size.h || rect?.height || 360;
    const onMove = (m: MouseEvent) => {
      const nextW = Math.max(minSize.w, Math.min(window.innerWidth - 24, Math.round(startW + (m.clientX - startX))));
      const nextH = Math.max(minSize.h, Math.min(window.innerHeight - 24, Math.round(startH + (m.clientY - startY))));
      setSize({ w: nextW, h: nextH });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      id={id}
      className={`floating-popup ${className}`}
      role="dialog"
      style={{
        left: pos.x,
        top: pos.y,
        width: size.w,
        ...(size.h ? { height: size.h } : {}),
      }}
    >
      <div className="floating-popup-head" onMouseDown={startDrag} data-tip="Drag header to move popup · Esc to close">
        <span className="floating-popup-title">{title}</span>
        <div className="floating-popup-actions">
          {headerActions}
          <button type="button" className="btn sm floating-popup-close" style={{ minWidth: 26, minHeight: 26 }} onClick={onClose} aria-label="Close popup" data-tip="Close (Esc)">✕</button>
        </div>
      </div>
      <div className="floating-popup-body">{children}</div>
      <div className="floating-popup-resize" onMouseDown={startResize} data-tip="Drag corner to resize popup" />
    </div>
  );
};

interface DetachedWindowOptions {
  active: boolean;
  title: string;
  rootId: string;
  windowName: string;
  theme: 'light' | 'dark';
  width: number;
  height: number;
  onFallbackFloat: () => void;
  onClose: () => void;
}

export function useDetachedWindow({
  active,
  title,
  rootId,
  windowName,
  theme,
  width,
  height,
  onFallbackFloat,
  onClose,
}: DetachedWindowOptions): HTMLElement | null {
  const popWinRef = React.useRef<Window | null>(null);
  const [popoutHost, setPopoutHost] = useState<HTMLElement | null>(null);
  const onFallbackRef = React.useRef(onFallbackFloat);
  const onCloseRef = React.useRef(onClose);
  onFallbackRef.current = onFallbackFloat;
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) {
      if (popWinRef.current && !popWinRef.current.closed) {
        try { popWinRef.current.close(); } catch { /* noop */ }
      }
      popWinRef.current = null;
      setPopoutHost(null);
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const mountIntoWindow = (win: Window) => {
      if (cancelled) { try { win.close(); } catch { /* noop */ } return; }
      popWinRef.current = win;
      win.document.title = title;
      win.document.documentElement.dataset.theme = theme;

      const head = win.document.head;
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach(node => {
        head.appendChild(node.cloneNode(true));
      });
      win.document.body.style.margin = '0';
      win.document.body.style.height = '100vh';
      win.document.body.style.display = 'flex';
      win.document.body.style.flexDirection = 'column';
      win.document.body.style.overflow = 'hidden';

      const container = win.document.createElement('div');
      container.id = rootId;
      container.style.flex = '1';
      container.style.display = 'flex';
      container.style.flexDirection = 'column';
      container.style.minHeight = '0';
      win.document.body.innerHTML = '';
      win.document.body.appendChild(container);
      setPopoutHost(container);

      const handleBeforeUnload = () => {
        popWinRef.current = null;
        setPopoutHost(null);
        onCloseRef.current();
      };
      win.addEventListener('beforeunload', handleBeforeUnload);
      pollTimer = setInterval(() => {
        if (win.closed) {
          if (pollTimer) clearInterval(pollTimer);
          handleBeforeUnload();
        }
      }, 450);
    };

    const openWindow = async () => {
      try {
        const dpi = (window as unknown as { documentPictureInPicture?: { requestWindow: (o?: { width?: number; height?: number }) => Promise<Window> } }).documentPictureInPicture;
        if (dpi?.requestWindow) {
          const w = await dpi.requestWindow({ width, height });
          mountIntoWindow(w);
          return;
        }
      } catch { /* fallback to window.open */ }

      const w = typeof window.open === 'function'
        ? window.open('', windowName, `popup=yes,width=${width},height=${height},resizable=yes`)
        : null;
      if (w) {
        mountIntoWindow(w);
      } else {
        onFallbackRef.current();
      }
    };

    void openWindow();
    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [active, rootId, windowName, width, height]);

  useEffect(() => {
    if (popWinRef.current && !popWinRef.current.closed) {
      popWinRef.current.document.documentElement.dataset.theme = theme;
      popWinRef.current.document.title = title;
    }
  }, [theme, title]);

  useEffect(() => () => {
    if (popWinRef.current && !popWinRef.current.closed) {
      try { popWinRef.current.close(); } catch { /* noop */ }
    }
  }, []);

  return popoutHost;
}
