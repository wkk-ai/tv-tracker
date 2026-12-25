import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type ToastAction = { label: string; run: () => void };
type Message = { id: number; text: string; actions: ToastAction[] };
type Notify = (text: string, actions?: ToastAction[]) => void;

const ToastContext = createContext<Notify>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [held, setHeld] = useState(false);
  const notify = useCallback<Notify>((text, actions = []) => setMessage({ id: Date.now(), text, actions }), []);

  useEffect(() => {
    if (!message || held) return;
    const timer = setTimeout(() => setMessage(null), message.actions.length ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [message, held]);

  const toast = useMemo(
    () =>
      message && (
        <div
          key={message.id}
          className="toast"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          <span>{message.text}</span>
          {message.actions.map((action) => (
            <button
              key={action.label}
              type="button"
              onClick={() => {
                setHeld(false);
                setMessage(null);
                action.run();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      ),
    [message],
  );

  return (
    <ToastContext value={notify}>
      {children}
      <div className="toast-area" role="status">
        {toast}
      </div>
    </ToastContext>
  );
}
