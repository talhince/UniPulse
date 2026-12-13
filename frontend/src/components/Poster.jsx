/**
 * A poster inside a cover frame of any shape. Club posters are often tall and full of text,
 * so the whole picture is shown, over a blurred copy of itself that fills the rest.
 */
export function Poster({ src, alt = '', className = '' }) {
  return (
    <div className={`relative overflow-hidden bg-paper-3 ${className}`}>
      <img src={src} alt="" loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" />
      <img src={src} alt={alt} loading="lazy" className="relative h-full w-full object-contain" />
    </div>
  );
}
