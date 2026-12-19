/**
 * mapfx-sfx.js — which sound goes with which mapfx effect.
 *
 * The table is derived from an audio analysis of ten reference map-explainer shorts (see docs/MAPFX.md,
 * "Sound"): sound accents land ~0.08 s AFTER the visual change, are sparse (about one stereo accent every
 * 3–4 s), are short low "thuds" or crisp high "ticks", and whooshes are rare. Only sound kinds the engine can
 * already synthesize (core/audio/synth_audio.py) are used, so no extra assets are needed.
 *
 * Usage (in a project's stage definition):
 *   import { sfxTimeline } from "/core/runtime/mapfx-sfx.js";
 *   events: [ ...sfxTimeline([{ id: "hookX", t: 0.4 }, { id: "flowRoute", t: 3.1 }, { id: "fillRegions", t: 9, count: 8 }]) ]
 */

/** Seconds the sound trails the visual change (median of the reference videos: +0.05 … +0.10 s). */
export const LEAD = 0.08;

/**
 * effect id → list of hits. dt = offset from the effect's start (s), gain = engine gain (0..1),
 * prio = 1 (essential) … 3 (decoration, dropped first when the soundtrack gets crowded).
 * `each: true` repeats the hit for every item of an effect that reveals many things (count × stagger).
 */
export const SFX = {
  hookX:       [{ sfx: "impact", dt: 0.0, gain: 0.9, prio: 1 }, { sfx: "riser", dt: -0.5, gain: 0.35, prio: 3 }],
  glowRegion:  [{ sfx: "chime", dt: 0.0, gain: 0.45, prio: 2 }],
  dimOutside:  [{ sfx: "sub_drop", dt: 0.0, gain: 0.5, prio: 2 }],
  flowRoute:   [{ sfx: "whoosh", dt: 0.0, gain: 0.55, prio: 1 }],
  dangerRoute: [{ sfx: "sub_drop", dt: 0.0, gain: 0.55, prio: 1 }, { sfx: "whoosh", dt: 0.05, gain: 0.4, prio: 2 }],
  measure:     [{ sfx: "data_tick", dt: 0.0, gain: 0.5, prio: 2 }, { sfx: "data_tick", dt: 0.3, gain: 0.5, prio: 2 }],
  borderLine:  [{ sfx: "marker", dt: 0.0, gain: 0.6, prio: 2 }, { sfx: "paper_flip", dt: 0.4, gain: 0.35, prio: 3 }],
  thick:       [{ sfx: "stamp", dt: 0.0, gain: 0.8, prio: 1 }],
  hatchFill:   [{ sfx: "shutter", dt: 0.0, gain: 0.35, prio: 3 }],
  flagFill:    [{ sfx: "pop", dt: 0.0, gain: 0.7, prio: 2, each: true, stagger: 0.28 }],
  bannerBadge: [{ sfx: "pop", dt: 0.0, gain: 0.8, prio: 1, each: true, stagger: 0.22 }],
  charBadge:   [{ sfx: "pop", dt: 0.0, gain: 0.9, prio: 1, each: true, stagger: 0.35 }, { sfx: "click", dt: 0.12, gain: 0.45, prio: 3 }],
  narrator:    [{ sfx: "pop", dt: 0.0, gain: 0.6, prio: 2 }],
  cloudLayer:  [{ sfx: "whoosh", dt: 0.0, gain: 0.22, prio: 3 }],
  fillRegions: [{ sfx: "data_tick", dt: 0.0, gain: 0.55, prio: 1, each: true, stagger: 0.14 }],
  continents:  [{ sfx: "sub_drop", dt: 0.0, gain: 0.6, prio: 1 }, { sfx: "chime", dt: 0.35, gain: 0.4, prio: 3 }],
  shotAt:      [{ sfx: "click", dt: 0.0, gain: 0.7, prio: 1, each: true, stagger: 0.62 }],
  terrain:     [{ sfx: "riser", dt: 0.0, gain: 0.3, prio: 3 }],
  arrow:       [{ sfx: "whoosh", dt: 0.0, gain: 0.5, prio: 2 }, { sfx: "pop", dt: 0.4, gain: 0.7, prio: 1 }],
  sticky:      [{ sfx: "paper_flip", dt: 0.0, gain: 0.7, prio: 1, each: true, stagger: 0.55 }],
  shipRoute:   [{ sfx: "whoosh", dt: 0.0, gain: 0.4, prio: 2 }],
  // camera moves (core/runtime/mapcam.js): sparse, soft — references use few whooshes, and a move should not fight the voice
  dive:        [{ sfx: "whoosh", dt: 0.0, gain: 0.45, prio: 2 }],
  pullBack:    [{ sfx: "whoosh", dt: 0.0, gain: 0.35, prio: 2 }, { sfx: "sub_drop", dt: 1.8, gain: 0.4, prio: 3 }],
  reveal:      [{ sfx: "sub_drop", dt: 0.0, gain: 0.5, prio: 2 }, { sfx: "chime", dt: 1.4, gain: 0.35, prio: 3 }],
  streetZoom:  [{ sfx: "riser", dt: 0.0, gain: 0.4, prio: 2 }, { sfx: "click", dt: 3.6, gain: 0.5, prio: 2 }],
  steps:       [{ sfx: "click", dt: 0.0, gain: 0.55, prio: 1, each: true, stagger: 1.2 }],
  follow:      [{ sfx: "whoosh", dt: 0.0, gain: 0.3, prio: 3 }],
  pan:         [{ sfx: "whoosh", dt: 0.0, gain: 0.3, prio: 3 }],
  cuts:        [{ sfx: "click", dt: 0.0, gain: 0.65, prio: 1, each: true, stagger: 0.7 }, { sfx: "shutter", dt: 0.0, gain: 0.25, prio: 3, each: true, stagger: 0.7 }],
  // opening hooks (core/runtime/mapfx-hooks.js): the first hit lands with the picture, one accent for the payoff
  hook_impossible:  [{ sfx: "whoosh", dt: 0.2, gain: 0.4, prio: 2 }, { sfx: "impact", dt: 1.8, gain: 0.95, prio: 1 }],
  hook_spotlight:   [{ sfx: "sub_drop", dt: 0.1, gain: 0.5, prio: 2 }, { sfx: "paper_flip", dt: 1.3, gain: 0.6, prio: 1 }, { sfx: "pop", dt: 1.7, gain: 0.6, prio: 2 }],
  hook_splitStat:   [{ sfx: "whoosh", dt: 0.2, gain: 0.4, prio: 2 }, { sfx: "data_tick", dt: 1.2, gain: 0.6, prio: 1 }, { sfx: "data_tick", dt: 1.7, gain: 0.6, prio: 1 }, { sfx: "chime", dt: 2.9, gain: 0.35, prio: 3 }],
  hook_closeness:   [{ sfx: "pop", dt: 0.2, gain: 0.7, prio: 1 }, { sfx: "pop", dt: 0.5, gain: 0.7, prio: 1 }, { sfx: "whoosh", dt: 0.9, gain: 0.5, prio: 2 }, { sfx: "radar_ping", dt: 1.7, gain: 0.55, prio: 1 }],
  hook_crowd:       [{ sfx: "sub_drop", dt: 0.0, gain: 0.6, prio: 1 }, { sfx: "riser", dt: 0.6, gain: 0.3, prio: 3 }, { sfx: "chime", dt: 1.6, gain: 0.55, prio: 1 }],
  hook_whatIf:      [{ sfx: "click", dt: 0.9, gain: 0.9, prio: 1 }, { sfx: "impact", dt: 1.1, gain: 0.8, prio: 1 }, { sfx: "whoosh", dt: 1.2, gain: 0.4, prio: 3 }],
  hook_counter:     [{ sfx: "riser", dt: 0.3, gain: 0.4, prio: 2 }, { sfx: "data_tick", dt: 1.4, gain: 0.5, prio: 2, each: true, stagger: 0.12 }, { sfx: "impact", dt: 2.6, gain: 0.8, prio: 1 }],
  hook_titleCard:   [{ sfx: "stamp", dt: 0.0, gain: 0.8, prio: 1 }, { sfx: "stamp", dt: 0.25, gain: 0.7, prio: 2 }, { sfx: "pop", dt: 0.6, gain: 0.8, prio: 1 }],
  hook_zoomNowhere: [{ sfx: "whoosh", dt: 0.1, gain: 0.45, prio: 2 }, { sfx: "riser", dt: 0.8, gain: 0.4, prio: 2 }, { sfx: "radar_ping", dt: 2.6, gain: 0.7, prio: 1 }, { sfx: "pop", dt: 3.0, gain: 0.6, prio: 2 }],
  flightArc:   [{ sfx: "whoosh", dt: 0.0, gain: 0.45, prio: 2 }, { sfx: "radar_ping", dt: 1.3, gain: 0.5, prio: 2 }],
};

/** Events (engine format: [{ t, sfx, gain }]) for one effect starting at t0. count = how many items it reveals; times = explicit offsets of each reveal. */
export function sfxFor(id, t0, { count = 1, gain = 1, lead = LEAD, g = id + t0, times = null } = {}) {
  const out = [];
  for (const h of SFX[id] || []) {
    const offs = h.each ? (times || Array.from({ length: Math.max(1, count) }, (_, i) => i * (h.stagger || 0))) : [0];   // times: explicit offsets (s) for uneven rhythms
    for (const off of offs) { const t = t0 + h.dt + off + lead; if (t >= 0) out.push({ t: +t.toFixed(3), sfx: h.sfx, gain: +Math.min(1, h.gain * gain).toFixed(3), prio: h.prio, g }); }
  }
  return out;
}

/**
 * Whole-film sound plan. scenes = [{ id, t, count? }]. Hits closer than `minGap` seconds to a stronger hit are
 * dropped (lowest priority first) so the track stays as sparse as the references. `prio` is stripped from the result.
 */
export function sfxTimeline(scenes, { minGap = 0.32 } = {}) {
  const all = scenes.flatMap((s) => sfxFor(s.id, s.t, s)).sort((a, b) => a.prio - b.prio || a.t - b.t);
  const kept = [];
  // hits of the same effect never thin each other out (a rapid reveal keeps its rhythm); only other effects do
  for (const e of all) if (!kept.some((k) => k.g !== e.g && Math.abs(k.t - e.t) < minGap)) kept.push(e);
  return kept.sort((a, b) => a.t - b.t).map(({ prio, g, ...e }) => e);
}
