"use client";

import { useEffect, useRef } from "react";

export function Waveform({ values }: { values: number[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = "#3d9b8f";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (values.length === 0) {
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
    } else {
      values.forEach((v, i) => {
        const x = (i / Math.max(1, values.length - 1)) * width;
        const y = height / 2 - v * (height * 0.38);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    }
    ctx.stroke();
  }, [values]);

  return <canvas ref={ref} className="wave" />;
}
