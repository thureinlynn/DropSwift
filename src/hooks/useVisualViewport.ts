import { useEffect, useState } from 'react';

interface VisualViewportState {
  height: number | null;
  offsetTop: number;
  keyboardOpen: boolean;
}

/**
 * Tracks the browser's visual viewport (which shrinks when mobile soft keyboards open
 * even when `fixed inset-0` / `dvh` stay full-height on iOS Safari and PWAs).
 */
export function useVisualViewport(active: boolean): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>({
    height: null,
    offsetTop: 0,
    keyboardOpen: false,
  });

  useEffect(() => {
    if (!active || typeof window === 'undefined') {
      setState({ height: null, offsetTop: 0, keyboardOpen: false });
      return;
    }

    const vv = window.visualViewport;
    if (!vv) return;

    const update = () => {
      const height = Math.round(vv.height);
      const offsetTop = Math.max(0, Math.round(vv.offsetTop));
      const keyboardHeight = window.innerHeight - height - offsetTop;
      const compactWhileTyping = vv.width < 768 && height < 560;
      setState({
        height,
        offsetTop,
        keyboardOpen: keyboardHeight > 110 || compactWhileTyping,
      });
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);

    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
    };
  }, [active]);

  return state;
}
