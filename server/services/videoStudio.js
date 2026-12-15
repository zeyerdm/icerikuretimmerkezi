// Remotion uyumlu programatik video / Reels kompozisyon tanımı üretici
import { POST_FORMATS } from './posts.js';

/**
 * Post Stüdyosu slaytlarını Remotion sahne zaman çizelgesine çevirir.
 * @param {{ format?: string, slides?: Array }} data
 * @param {{ fps?: number, secPerSlide?: number, title?: string }} opts
 */
export function buildRemotionSpec(data, { fps = 30, secPerSlide = 3, title = 'zanvas-video' } = {}) {
  const format = POST_FORMATS[data && data.format] ? data.format : '9:16';
  const dim = POST_FORMATS[format];
  const slides = Array.isArray(data && data.slides) ? data.slides : [];
  const framesPerSlide = Math.max(15, Math.round(fps * secPerSlide));

  const scenes = slides.map((s, idx) => ({
    index: idx,
    from: idx * framesPerSlide,
    durationInFrames: framesPerSlide,
    bg: s.bg || '#ffffff',
    transition: idx === 0 ? 'fadeIn' : 'slideLeft',
    layers: (s.layers || []).map((l, li) => ({
      id: l.id || `l${idx}-${li}`,
      type: l.type,
      role: l.role || null,
      x: l.x,
      y: l.y,
      w: l.w,
      h: l.h,
      text: l.text,
      color: l.color,
      font: l.font,
      size: l.size,
      src: l.src,
      svg: l.svg,
      enterFrame: Math.min(framesPerSlide - 5, li * 4)
    }))
  }));

  return {
    engine: 'remotion',
    compositionId: String(title || 'zanvas-video').replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 48) || 'zanvas-video',
    fps,
    width: dim.w,
    height: dim.h,
    durationInFrames: Math.max(framesPerSlide, scenes.length * framesPerSlide),
    scenes
  };
}
