import { useEffect, useRef } from 'react';
import { useTheme } from '../context/ThemeContext.jsx';

/** Everything worth tuning is here. */
const CONFIG = {
  // Dots and lines are "r, g, b"; cursor = lines to the mouse pointer.
  colors: {
    LIGHT: { node: '32, 52, 100', link: '32, 52, 100', cursor: '52, 84, 170' }, // navy on warm paper
    DARK: { node: '150, 215, 255', link: '130, 190, 255', cursor: '255, 170, 120' }, // neon on warm black
  },
  nodes: { desktop: 80, mobile: 35 },
  mobileBreakpoint: 768, // px
  radius: [1.2, 2.4], // dot size, px
  speed: [0.12, 0.45], // px per frame at 60 fps
  linkDistance: 130, // px
  linkOpacity: 0.28, // strongest line, when two dots touch
  nodeOpacity: 0.5,
  mouseRadius: 160, // px
  mouseOpacity: 0.6,
  mousePull: 0.6, // px per frame towards the pointer, at most
  mouseGap: 36, // dots stop this far from the pointer so they don't pile up on it
};

const between = ([min, max]) => min + Math.random() * (max - min);

function createNode(width, height) {
  const angle = Math.random() * Math.PI * 2;
  const speed = between(CONFIG.speed);
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: between(CONFIG.radius),
  };
}

/**
 * Constellation background on a plain <canvas>. It sits behind the page and never takes
 * clicks; the pointer is followed through window events.
 */
export function ParticleBackground() {
  const canvasRef = useRef(null);
  const { theme } = useTheme();
  // The loop reads colours from a ref, so switching theme does not restart the animation.
  const themeRef = useRef(theme);
  const redraw = useRef(() => {});

  useEffect(() => {
    themeRef.current = theme;
    redraw.current();
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let nodes = [];
    let mouse = null;
    let frame = 0;
    let last = 0;

    const line = (a, b, rgb, opacity) => {
      ctx.strokeStyle = `rgba(${rgb}, ${opacity})`;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    };

    const draw = () => {
      const colors = CONFIG.colors[themeRef.current] ?? CONFIG.colors.LIGHT;
      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          if (distance < CONFIG.linkDistance) {
            line(a, b, colors.link, (1 - distance / CONFIG.linkDistance) * CONFIG.linkOpacity);
          }
        }
        if (mouse) {
          const distance = Math.hypot(a.x - mouse.x, a.y - mouse.y);
          if (distance < CONFIG.mouseRadius) {
            line(a, mouse, colors.cursor, (1 - distance / CONFIG.mouseRadius) * CONFIG.mouseOpacity);
          }
        }
      }
      ctx.fillStyle = `rgba(${colors.node}, ${CONFIG.nodeOpacity})`;
      for (const node of nodes) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    /** step = elapsed time in 60 fps frames, so speed is the same on 60 and 144 Hz screens. */
    const move = (step) => {
      for (const node of nodes) {
        node.x += node.vx * step;
        node.y += node.vy * step;
        // Magnetic pull: shifts the position only, so dots keep their own speed afterwards.
        if (mouse) {
          const dx = mouse.x - node.x;
          const dy = mouse.y - node.y;
          const distance = Math.hypot(dx, dy);
          if (distance < CONFIG.mouseRadius && distance > CONFIG.mouseGap) {
            const pull = (1 - distance / CONFIG.mouseRadius) * CONFIG.mousePull * step;
            node.x += (dx / distance) * pull;
            node.y += (dy / distance) * pull;
          }
        }
        // Bounce off the edges.
        if (node.x < 0 || node.x > width) {
          node.vx = node.x < 0 ? Math.abs(node.vx) : -Math.abs(node.vx);
          node.x = Math.min(Math.max(node.x, 0), width);
        }
        if (node.y < 0 || node.y > height) {
          node.vy = node.y < 0 ? Math.abs(node.vy) : -Math.abs(node.vy);
          node.y = Math.min(Math.max(node.y, 0), height);
        }
      }
    };

    const tick = (time) => {
      move(last ? Math.min((time - last) / (1000 / 60), 3) : 1);
      last = time;
      draw();
      frame = requestAnimationFrame(tick);
    };

    /** Animate, or show one still frame when the user asks for reduced motion. */
    const start = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (reduced.matches) {
        mouse = null;
        draw();
      } else {
        frame = requestAnimationFrame(tick);
      }
    };

    const resize = () => {
      const oldWidth = width;
      const oldHeight = height;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      // Draw at the screen's real pixel density so lines stay sharp on high-DPI displays.
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

      // Keep the existing picture, stretched to the new size, and adjust the dot count.
      for (const node of nodes) {
        node.x *= oldWidth ? width / oldWidth : 1;
        node.y *= oldHeight ? height / oldHeight : 1;
      }
      const count = width < CONFIG.mobileBreakpoint ? CONFIG.nodes.mobile : CONFIG.nodes.desktop;
      nodes = nodes.slice(0, count);
      while (nodes.length < count) nodes.push(createNode(width, height));
      draw();
    };

    const onMouseMove = (event) => {
      if (!reduced.matches) mouse = { x: event.clientX, y: event.clientY };
    };
    const onMouseLeave = () => {
      mouse = null;
    };
    // A tap fires one synthetic mousemove and never "leaves", so clear it after the tap.
    const onClick = (event) => {
      if (event.pointerType === 'touch') onMouseLeave();
    };
    const onMouseOut = (event) => {
      if (!event.relatedTarget) onMouseLeave(); // the pointer left the window
    };

    redraw.current = () => {
      if (reduced.matches) draw();
    };
    resize();
    start();

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('mouseout', onMouseOut);
    window.addEventListener('blur', onMouseLeave);
    window.addEventListener('click', onClick, true);
    reduced.addEventListener('change', start);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseout', onMouseOut);
      window.removeEventListener('blur', onMouseLeave);
      window.removeEventListener('click', onClick, true);
      reduced.removeEventListener('change', start);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: -1, pointerEvents: 'none' }}
    />
  );
}
