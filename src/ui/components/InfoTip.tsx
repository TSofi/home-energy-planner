import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GLOSSARY, type Term } from "../glossary";

/** A small "i" button that explains a word in simple language. */
export function InfoTip({ term }: { term: Term }) {
  const { title, text } = GLOSSARY[term];
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });

  // Below the button, moved so that it always stays inside the window.
  useLayoutEffect(() => {
    if (!open || !button.current || !box.current) return;
    const at = button.current.getBoundingClientRect();
    const { width, height } = box.current.getBoundingClientRect();
    const left = Math.max(8, Math.min(at.left - 12, document.documentElement.clientWidth - width - 8));
    const below = at.bottom + 6;
    const top = below + height > window.innerHeight - 8 ? Math.max(8, at.top - height - 6) : below;
    setPosition({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!button.current?.contains(target) && !box.current?.contains(target)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Only this box closes, not the window it is in.
      e.preventDefault();
      close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="info-button"
        aria-label={`What does "${title}" mean?`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        i
      </button>
      {open &&
        createPortal(
          <div ref={box} id={id} className="info-box" role="tooltip" style={position}>
            <strong>{title}</strong>
            {text.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>,
          // An open window lies above the page, so the box has to be inside it.
          button.current?.closest("dialog") ?? document.body,
        )}
    </>
  );
}
