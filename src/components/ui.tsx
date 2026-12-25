import { Tv, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function Loading() {
  return (
    <p className="loading" role="status">
      Loading…
    </p>
  );
}

export function Problem({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <div className="empty" role="alert">
      <p>{error.message}</p>
      <button type="button" className="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/** Artwork with a quiet stand-in when TVmaze has none or it fails to load. */
export function Artwork({ src, kind, eager }: { src: string | null; kind: "poster" | "still"; eager?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [width, height] = kind === "poster" ? [210, 295] : [250, 140];
  return (
    <span className={`artwork ${kind}`}>
      {src && failed !== src ? (
        <img
          src={src}
          alt=""
          width={width}
          height={height}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailed(src)}
        />
      ) : (
        <Tv size={kind === "poster" ? 32 : 20} aria-hidden="true" />
      )}
    </span>
  );
}

export function Progress({ watched, total, rewatch }: { watched: number; total: number; rewatch?: boolean }) {
  return (
    <span className="progress" aria-hidden="true">
      <span className={rewatch ? "rewatch" : ""} style={{ transform: `scaleX(${total ? watched / total : 0})` }} />
    </span>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button tip-left" aria-label="Close" data-tip="Close" onClick={onClose}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
