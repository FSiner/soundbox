import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";

// 칸보다 긴 글자는 천천히 흘려서 끝까지 읽히게 한다. 짧으면 그냥 보여 준다.
// 움직임 줄이기를 켠 사람에게는 흘리지 않고 말줄임표로 자른다.
export function Marquee({ text, className = "" }: { text: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);

  useLayoutEffect(() => {
    const b = box.current;
    const i = inner.current;
    if (!b || !i) return;
    const measure = () => setOver(i.offsetWidth > b.clientWidth + 1 ? i.offsetWidth : 0);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    return () => ro.disconnect();
  }, [text]);

  return (
    <span ref={box} className={`marquee block min-w-0 overflow-hidden whitespace-nowrap ${className}`} title={text} data-over={over ? "1" : "0"}>
      <span
        className="marquee-track inline-block"
        style={over ? ({ "--marquee-dur": `${Math.max(6, (over + 48) / 32)}s` } as CSSProperties) : undefined}
      >
        <span className={over ? "inline-block pr-12" : "inline-block"}>
          <span ref={inner} className="inline-block">{text}</span>
        </span>
        {over > 0 && (
          <span className="inline-block pr-12" aria-hidden>
            {text}
          </span>
        )}
      </span>
    </span>
  );
}
