import { AnimatePresence, motion } from 'motion/react';
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { SPRINGS } from '../motion.ts';

interface SnackbarItem {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

interface SnackbarCtx {
  show: (message: string, opts?: { actionLabel?: string; onAction?: () => void | Promise<void> }) => void;
  showUndo: (message: string, onUndo: () => void | Promise<void>) => void;
}

const Ctx = createContext<SnackbarCtx>({
  show: () => {},
  showUndo: () => {},
});

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<SnackbarItem | null>(null);
  const timerRef = useRef<number | null>(null);
  const seqRef = useRef(1);

  const dismiss = useCallback(() => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setItem(null);
  }, []);

  const show = useCallback(
    (message: string, opts?: { actionLabel?: string; onAction?: () => void | Promise<void> }) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      const id = seqRef.current++;
      setItem({ id, message, actionLabel: opts?.actionLabel, onAction: opts?.onAction });
      timerRef.current = window.setTimeout(
        () => setItem((cur) => (cur?.id === id ? null : cur)),
        opts?.onAction ? 6000 : 3500,
      );
    },
    [],
  );

  const showUndo = useCallback(
    (message: string, onUndo: () => void | Promise<void>) => {
      show(message, { actionLabel: 'Desfazer', onAction: onUndo });
    },
    [show],
  );

  return (
    <Ctx.Provider value={{ show, showUndo }}>
      {children}
      <div className="pf-snackbar-host" aria-live="polite">
        <AnimatePresence>
          {item && (
            <motion.div
              key={item.id}
              data-settle
              className="pf-snackbar"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={SPRINGS.spatialFast}
            >
              <span className="pf-snackbar-msg">{item.message}</span>
              {item.actionLabel && item.onAction && (
                <button
                  type="button"
                  className="pf-snackbar-action"
                  onClick={() => {
                    const fn = item.onAction!;
                    dismiss();
                    void fn();
                  }}
                >
                  {item.actionLabel}
                </button>
              )}
              <button type="button" className="pf-snackbar-close" aria-label="Fechar aviso" onClick={dismiss}>
                ×
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export function useSnackbar(): SnackbarCtx {
  return useContext(Ctx);
}
