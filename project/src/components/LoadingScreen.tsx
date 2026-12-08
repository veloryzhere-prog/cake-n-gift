import { useEffect, useState } from 'react';

export default function LoadingScreen() {
  const [hidden, setHidden] = useState(false);
  const [removed, setRemoved] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setHidden(true), 1100);
    const t2 = setTimeout(() => setRemoved(true), 1600);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (removed) return null;

  return (
    <div
      className="brand-loader"
      style={{
        opacity: hidden ? 0 : 1,
        transition: 'opacity 0.5s ease',
        pointerEvents: hidden ? 'none' : 'auto',
      }}
    >
      <img
        src="/ChatGPT_Image_Aug_15,_2026,_12_18_07_AM.png"
        alt="Cake n Gifts"
        className="h-24 w-64 max-w-[80vw] object-contain"
      />
      <div className="brand-loader-ring" />
    </div>
  );
}
