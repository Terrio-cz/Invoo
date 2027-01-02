import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Eyes } from './Eyes';

type ToastMood = 'watch' | 'happy';

interface ToastItem {
  id: number;
  text: string;
  mood: ToastMood;
}

type PushToast = (text: string, mood?: ToastMood) => void;

const SHOWN_MS = 6000;

const ToastContext = createContext<PushToast>(() => {});

function Toast({ toast: { id, text, mood }, onOver }: { toast: ToastItem; onOver: (id: number) => void }) {
  // Its time starts with the frame after the one that shows it: a page that stands still meanwhile, or is in a hidden
  // tab, would otherwise take the message away before anybody could see it.
  useEffect(() => {
    let timer: number | undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        timer = window.setTimeout(() => onOver(id), SHOWN_MS);
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [id, onOver]);
  return (
    <div className="toast">
      <Eyes size={18} mood={mood} />
      <span>{text}</span>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const push = useCallback<PushToast>((text, mood = 'watch') => {
    const id = ++counter.current;
    setToasts((current) => [...current.slice(-2), { id, text, mood }]);
  }, []);
  const remove = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onOver={remove} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): PushToast {
  return useContext(ToastContext);
}
