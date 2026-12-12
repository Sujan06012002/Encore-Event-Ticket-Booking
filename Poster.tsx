import React from "react";
const colors = [
  "#b6a1ff",
  "#ff8859",
  "#fcafcf",
  "#bcdf75",
  "#8adadc",
  "#ffcf52",
];
export function Poster({ id }: { id: number }) {
  const n = (id - 1) % 6;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 190"
      className="w-full"
      style={{ background: colors[n] }}
    >
      <g fill="none" stroke="#191821" strokeWidth="3">
        {Array.from({ length: 32 }, (_, i) => {
          switch (n % 3) {
            case 0:
              return (
                <ellipse
                  key={i}
                  cx={80 + i * 8}
                  cy={95 + 38 * Math.sin(i / 5)}
                  rx="48"
                  ry="100"
                  transform={`rotate(${i * 5} ${80 + i * 8} ${95 + 38 * Math.sin(i / 5)})`}
                />
              );
            case 1:
              return (
                <rect
                  key={i}
                  x={30 + i * 6}
                  y={-100 + i * 5}
                  width="180"
                  height="190"
                  transform={`rotate(${i * 3} 200 95)`}
                />
              );
            default:
              return (
                <circle
                  key={i}
                  cx={200 + 58 * Math.sin(i / 6)}
                  cy={90 + i}
                  r={i * 5}
                  strokeWidth="4"
                />
              );
          }
        })}
      </g>
    </svg>
  );
}
