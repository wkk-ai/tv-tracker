import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type ToastAction = { label: string; run: () => void };
type Message = { id: number; text: string; actions: ToastAction[]; retries: (() => void)[] };
/** With "retry" the message gets a "Try again" button. Failures shown together are repeated together. */
type Notify = (text: string, actions?: ToastAction[], retry?: () => void) => void;

const ToastContext = createContext<Notify>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [held, setHeld] = useState(false);
  const notify = useCallback<Notify>((text, actions = [], retry) => {
    setHeld(false);
    const id = performance.now();
    setMessage((current) => {
      if (!retry) return { id, text, actions, retries: [] };
      const retries = [...(current?.retries ?? []), retry];
      const again = { label: "Try again", run: () => retries.forEach((run) => run()) };
      return { id, text: retries.length > 1 ? `${retries.length} changes not saved` : text, actions: [again], retries };
    });
  }, []);

  // Stays while the pointer or keyboard is on it.
  useEffect(() => {
    if (!message || held) return;
    const timer = setTimeout(() => setMessage(null), message.actions.length ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [message, held]);

  return (
    <ToastContext value={notify}>
      {children}
      <div className="toast-area" role="status">
        {message && (
          <div
            key={message.id}
            className="toast"
            onPointerEnter={(event) => setHeld(event.pointerType === "mouse")}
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
        )}
      </div>
    </ToastContext>
  );
}
