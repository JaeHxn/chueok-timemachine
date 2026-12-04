// 화면 곳곳에서 같이 쓰는 것: 창(Astryx Dialog), 사진, 일력 한 장.
import { Dialog } from "@astryxdesign/core/Dialog";

// 모든 창은 <dialog> 최상위 층에 뜬다. 나중에 연 창이 위에 쌓인다.
export function Sheet({ label, className = "", width = 460, onClose, children }) {
  return (
    <Dialog isOpen onOpenChange={(open) => { if (!open) onClose(); }} aria-label={label} className={`sheet ${className}`} width={`min(${width}px, 94vw)`} maxHeight="92dvh" padding={0}>
      <div className="sheet-body">{children}</div>
    </Dialog>
  );
}

// 사진이 아직 안 왔거나 불러오지 못해도 빈 칸 대신 그해 일력 숫자가 보인다.
export function Photo({ src, alt, year, eager = false }) {
  return (
    <span className="photo">
      <span className="photo-year" aria-hidden="true">{year}</span>
      {src && <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} onError={(e) => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}

// 일력 한 장. 위의 빨간 철끈, 큰 숫자, 아래 뜯는 선.
export function Leaf({ className = "", band, children }) {
  return (
    <div className={`leaf ${className}`}>
      <div className="leaf-band">{band}</div>
      <div className="leaf-page">{children}</div>
    </div>
  );
}
