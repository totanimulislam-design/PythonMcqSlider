import { useEffect, useRef } from "react";

/**
 * OLED Aurora & Starfield Atmosphere.
 *
 * A fixed, full-viewport backdrop that sits behind the whole app:
 *  - three drifting aurora-borealis ribbons (CSS, see index.css)
 *  - a soft cursor-reactive ambient glow
 *  - a 60fps multi-layer parallax starfield with the occasional shooting star
 *
 * It is purely decorative: aria-hidden, pointer-events none, and never
 * interferes with the UI that floats above it.
 */
export default function Atmosphere() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvasEl = canvasRef.current;
    const glowEl = glowRef.current;
    if (!canvasEl || !glowEl) return;
    const context = canvasEl.getContext("2d", { alpha: true });
    if (!context) return;

    // Non-null locals so the closures below type-check and never see null.
    const canvas: HTMLCanvasElement = canvasEl;
    const glow: HTMLDivElement = glowEl;
    const ctx: CanvasRenderingContext2D = context;

    let width = 0;
    let height = 0;
    let dpr = 1;

    // Smoothed pointer coordinates for organic parallax & ambient glow.
    const pointer = {
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.5,
      targetX: window.innerWidth * 0.5,
      targetY: window.innerHeight * 0.5,
      active: false,
    };

    // Star depth tiers: distant crisp dust, mid-field stars, bright accents.
    const LAYER_CONFIGS = [
      { density: 0.00014, minR: 0.45, maxR: 0.9, parallax: 6, speed: 0.015, tint: [226, 232, 240] },
      { density: 0.000065, minR: 0.85, maxR: 1.4, parallax: 14, speed: 0.03, tint: [199, 210, 254] },
      { density: 0.000022, minR: 1.25, maxR: 1.9, parallax: 24, speed: 0.05, tint: [165, 243, 252] },
    ];

    let stars: {
      x: number; y: number; r: number; baseAlpha: number;
      twinkleSpeed: number; twinklePhase: number; driftX: number; driftY: number;
      parallax: number; tint: number[]; hasCrossGlow: boolean;
    }[] = [];
    let shootingStars: {
      x: number; y: number; vx: number; vy: number;
      length: number; life: number; maxLife: number;
    }[] = [];
    let nextMeteorTime = performance.now() + 2600;

    function resizeCanvas() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initStars();
    }

    function initStars() {
      stars = [];
      const area = width * height;

      LAYER_CONFIGS.forEach((layer, layerIndex) => {
        const count = Math.max(18, Math.floor(area * layer.density));
        for (let i = 0; i < count; i++) {
          stars.push({
            x: Math.random() * width,
            y: Math.random() * height,
            r: layer.minR + Math.random() * (layer.maxR - layer.minR),
            baseAlpha: 0.22 + Math.random() * 0.62,
            twinkleSpeed: 0.0008 + Math.random() * 0.0022,
            twinklePhase: Math.random() * Math.PI * 2,
            driftX: (Math.random() - 0.5) * layer.speed,
            driftY: -layer.speed * (0.4 + Math.random() * 0.8),
            parallax: layer.parallax,
            tint: layer.tint,
            hasCrossGlow: layerIndex === 2 && Math.random() < 0.35,
          });
        }
      });
    }

    function spawnShootingStar() {
      const startX = width * (0.15 + Math.random() * 0.75);
      const startY = height * (0.04 + Math.random() * 0.35);
      const angle = Math.PI * (0.68 + Math.random() * 0.14); // Diagonal down-left
      const speed = 7.5 + Math.random() * 4.5;

      shootingStars.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: 95 + Math.random() * 75,
        life: 0,
        maxLife: 48 + Math.random() * 24,
      });
    }

    function handlePointerMove(clientX: number, clientY: number) {
      pointer.targetX = clientX;
      pointer.targetY = clientY;
      if (!pointer.active) {
        pointer.active = true;
        glow.style.opacity = "1";
      }
    }

    const onPointer = (e: PointerEvent) => handlePointerMove(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => {
      if (e.touches && e.touches[0]) handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onResize = () => resizeCanvas();

    function render(now: number) {
      // Smooth pointer interpolation.
      pointer.x += (pointer.targetX - pointer.x) * 0.05;
      pointer.y += (pointer.targetY - pointer.y) * 0.05;

      if (pointer.active) {
        glow.style.background = `radial-gradient(520px circle at ${pointer.x.toFixed(1)}px ${pointer.y.toFixed(1)}px, rgba(99, 102, 241, 0.14), rgba(34, 211, 238, 0.07) 42%, transparent 75%)`;
      }

      // Normalized offset (-0.5 to 0.5) for subtle depth parallax.
      const normX = width > 0 ? pointer.x / width - 0.5 : 0;
      const normY = height > 0 ? pointer.y / height - 0.5 : 0;

      ctx.clearRect(0, 0, width, height);

      // 1. Render the multi-layered twinkling starfield.
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];

        // Gentle cosmic drift.
        s.x += s.driftX;
        s.y += s.driftY;

        if (s.x < -10) s.x = width + 10;
        if (s.x > width + 10) s.x = -10;
        if (s.y < -10) s.y = height + 10;
        if (s.y > height + 10) s.y = -10;

        const drawX = s.x - normX * s.parallax;
        const drawY = s.y - normY * s.parallax;

        // Smooth sine twinkle.
        const twinkle = 0.55 + 0.45 * Math.sin(now * s.twinkleSpeed + s.twinklePhase);
        const alpha = Math.min(1, s.baseAlpha * twinkle);
        const [r, g, b] = s.tint;

        ctx.beginPath();
        ctx.arc(drawX, drawY, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.fill();

        // Ultra-subtle optical halo on the brightest stars.
        if (s.hasCrossGlow && twinkle > 0.78) {
          ctx.beginPath();
          ctx.arc(drawX, drawY, s.r * 2.8, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.14).toFixed(3)})`;
          ctx.fill();
        }
      }

      // 2. Occasional ultra-subtle shooting stars.
      if (now >= nextMeteorTime) {
        spawnShootingStar();
        nextMeteorTime = now + 4500 + Math.random() * 6500;
      }

      for (let i = shootingStars.length - 1; i >= 0; i--) {
        const m = shootingStars[i];
        m.x += m.vx;
        m.y += m.vy;
        m.life += 1;

        const progress = m.life / m.maxLife;
        const fade = Math.sin(progress * Math.PI) * 0.55;

        const mag = Math.hypot(m.vx, m.vy) || 1;
        const tailX = m.x - (m.vx / mag) * m.length;
        const tailY = m.y - (m.vy / mag) * m.length;

        const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
        grad.addColorStop(0, `rgba(224, 242, 254, ${fade.toFixed(3)})`);
        grad.addColorStop(0.35, `rgba(129, 140, 248, ${(fade * 0.45).toFixed(3)})`);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");

        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tailX, tailY);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.25;
        ctx.lineCap = "round";
        ctx.stroke();

        if (m.life >= m.maxLife) {
          shootingStars.splice(i, 1);
        }
      }

      raf = requestAnimationFrame(render);
    }

    resizeCanvas();
    let raf = requestAnimationFrame(render);

    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("touchmove", onTouch);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <div className="atmosphere" aria-hidden="true">
      {/* Multi-layered drifting aurora-borealis ribbons */}
      <div className="aurora-layer aurora-1" />
      <div className="aurora-layer aurora-2" />
      <div className="aurora-layer aurora-3" />

      {/* Soft cursor-reactive ambient glow */}
      <div ref={glowRef} className="cursor-ambient-glow" />

      {/* 60fps multi-layer parallax starfield & subtle shooting stars */}
      <canvas ref={canvasRef} className="starfield-canvas" />
    </div>
  );
}
