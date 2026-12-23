import { clsx } from 'clsx';
import { memo, useContext, useEffect } from 'react';
import styles from '../centurion.module.css';
import { CurrentColors } from '../index';
import { imports, tweenMax } from '../scripts/imports';
import { lavalampFragment, lavalampJavascript, lavalampVertex } from '../scripts/lavalamp';
import { AuthContext } from '../../../contexts/AuthContext';

interface Props {
  colors: CurrentColors;
  /** Progression in the mix, preferably a value in [0, 100] */
  progression: number;
}

/** React never executes the inline scripts it renders, so add them to the document ourselves */
function runScript(code: string): HTMLScriptElement {
  const script = document.createElement('script');
  script.text = code;
  document.head.append(script);
  return script;
}

function Background({ colors, progression }: Props) {
  const { screen } = useContext(AuthContext);
  const { start, end } = colors;
  const scaleFactor = screen?.scaleFactor;

  // Must stay above the lavalamp effect, which uses the globals these scripts define
  useEffect(() => {
    const scripts = [runScript(imports()), runScript(tweenMax())];
    return () => scripts.forEach((script) => script.remove());
  }, []);

  useEffect(() => {
    let script: HTMLScriptElement | undefined;
    // Run at most once per frame: overlapping runs each add their own set of metaballs
    const frame = requestAnimationFrame(() => {
      script = runScript(lavalampJavascript(start, end, progression, scaleFactor));
    });
    return () => {
      cancelAnimationFrame(frame);
      script?.remove();
    };
  }, [start, end, progression, scaleFactor]);

  return (
    <div className="h-screen w-full top-0 left-0 absolute -z-20">
      <script type="x-shader/x-vertex" id="vertexMetaballs">
        {lavalampVertex()}
      </script>
      <script type="x-shader/x-fragment" id="fragmentMetaballs">
        {lavalampFragment()}
      </script>

      <div
        className={clsx(styles.fullscreen, styles.wallpaper, '-z-20')}
        style={{
          ['--start-color-animation' as string]: colors.end,
          ['--end-color-animation' as string]: colors.start,
        }}
      >
        <canvas id="lavalamp-canvas" className={clsx(styles.fullscreen)}></canvas>
      </div>
    </div>
  );
}

export default memo(Background);
