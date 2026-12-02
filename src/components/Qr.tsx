import { useMemo } from "react";
import { encode } from "uqr";

// 휴대폰 카메라로 찍는 QR. 한 줄에서 이어진 칸은 한 번에 그려 SVG를 가볍게 한다. 둘레 흰 여백(p-4)이 있어야 잘 찍힌다.
export function Qr({ text, label, className = "" }: { text: string; label: string; className?: string }) {
  const { d, n } = useMemo(() => {
    const { data } = encode(text, { ecc: "M", border: 0 });
    let path = "";
    data.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!row[x]) continue;
        let run = 1;
        while (row[x + run]) run++;
        path += `M${x} ${y}h${run}v1h-${run}z`;
        x += run - 1;
      }
    });
    return { d: path, n: data.length };
  }, [text]);

  return (
    <div className={`rounded-xl bg-white p-4 shadow-sm ring-1 ring-line ${className}`}>
      <svg role="img" aria-label={label} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className="block size-full">
        <path d={d} fill="#1d2b36" />
      </svg>
    </div>
  );
}
