import { useState } from "react";
import { sizedImage, shapeOf } from "../lib/img";

// An <img> that asks for a picture about `w` pixels wide. If the small copy can't be
// had (service down, monthly allowance used up), it quietly falls back to the original.
// Once it has loaded it says its own shape, data-shape="wide" | "tall" | "square", from the
// picture's real size, so a shop card can put a wide piece's words under it instead of over it
// (Andy, 2026-12-02: "we need the art to be shown either way !").
export default function Pic({ src, w = 640, q = 75, onError, onLoad, ...rest }) {
  const small = sizedImage(src, w, q);
  const [shape, setShape] = useState(null);
  return (
    <img
      decoding="async"
      {...rest}
      data-shape={shape || undefined}
      src={small}
      onLoad={(e) => {
        const el = e.currentTarget;
        setShape(shapeOf(el.naturalWidth, el.naturalHeight));
        onLoad?.(e);
      }}
      onError={(e) => {
        const el = e.currentTarget;
        if (small !== src && el.dataset.orig !== src) { el.dataset.orig = src; el.src = src; return; }
        onError?.(e);
      }}
    />
  );
}
