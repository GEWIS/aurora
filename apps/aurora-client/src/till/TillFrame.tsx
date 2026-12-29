import { useEffect, useRef } from 'react';

interface Props {
  src: string;
}

/**
 * The POS, filling the whole screen
 */
export default function TillFrame({ src }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);

  // PIN keys and card readers type on the keyboard, so the POS must have the focus
  const focusPos = () => frame.current?.contentWindow?.focus();

  useEffect(() => {
    window.addEventListener('focus', focusPos);
    return () => window.removeEventListener('focus', focusPos);
  }, []);

  return (
    <iframe
      ref={frame}
      src={src}
      title="SudoSOS"
      allow="clipboard-write"
      className="fixed inset-0 h-full w-full border-0"
      onLoad={focusPos}
    />
  );
}
