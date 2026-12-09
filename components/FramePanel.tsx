'use client';
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight, Ban, Grid2x2, LayoutTemplate, Link2, Link2Off, Shapes, WrapText, Eye, EyeOff, Image as ImageIcon, ImageOff, ImageUp, Minus, Palette, Plus, Scan, Video } from 'lucide-react';
import { fillMedia, type BoxAlign, type FrameLook } from '@/lib/figma/blocks';
import { FillPicker } from '@/components/FillPicker';
import { isAuto } from '@/lib/frames';
import { ScaleSelect } from '@/components/GuideStyles';

// A frame in the design panel, laid out like Figma's: Auto layout (flow, resizing, alignment, gap, padding, clip),
// Appearance (opacity, corner radius), Fill (colour, image or video) and Stroke (colour, opacity, position, weight).

const I = { size: 15, strokeWidth: 1.75, 'aria-hidden': true } as const;
type Size = 'fill' | 'hug' | number | undefined;

function Seg<T extends string>({ value, opts, set, label }: { value: T; opts: [T, string, React.ReactNode][]; set: (v: T) => void; label: string }) {
  return <div className="tx-seg fp-grow" role="radiogroup" aria-label={label}>{opts.map(([v, l, icon]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => set(v)} aria-label={l} data-tip={l}>{icon}</button>)}</div>;
}
function Num({ value, placeholder, set, label, icon, unit, min = 0, max = 2000, step = 1 }: { value?: number; placeholder?: string | number; set: (n: number | undefined) => void; label: string; icon?: React.ReactNode; unit?: string; min?: number; max?: number; step?: number }) {
  return <label className="tx-in tx-unit" data-tip={label}>{icon}<input type="number" min={min} max={max} step={step} value={value ?? ''} placeholder={placeholder === undefined ? '' : String(placeholder)} onChange={(e) => set(e.target.value === '' ? undefined : Math.max(min, Math.min(max, Number(e.target.value))))} aria-label={label} />{unit ? <i>{unit}</i> : null}</label>;
}
/** W or H: a number when fixed, else Fill or Hug, with a menu to switch, as in Figma */
function SizeField({ axis, value, set, fallback, shown, follows }: { axis: 'W' | 'H'; value: Size; set: (v: Size) => void; fallback: 'fill' | 'hug'; shown?: number; follows?: boolean }) {
  const mode = typeof value === 'number' ? 'fixed' : value || fallback;
  if (follows) return <div className="fp-size fp-follows" data-tip="Follows the width, to keep the proportions">
    <span className="fp-axis">{axis}</span>
    <input type="number" min={8} max={4000} value={shown ? Math.round(shown) : ''} placeholder="Auto" onChange={(e) => set(e.target.value ? Number(e.target.value) : undefined)} aria-label="Height in pixels (sets the width to keep the proportions)" />
  </div>;
  return <div className="fp-size">
    <span className="fp-axis">{axis}</span>
    <input type="number" min={8} max={4000} value={typeof value === 'number' ? value : ''} placeholder={shown ? String(Math.round(shown)) : ''} onChange={(e) => set(e.target.value ? Number(e.target.value) : undefined)} aria-label={`${axis === 'W' ? 'Width' : 'Height'} in pixels`} />
    <select value={mode} onChange={(e) => set(e.target.value === 'fixed' ? (typeof value === 'number' ? value : 240) : e.target.value === fallback ? undefined : (e.target.value as 'fill' | 'hug'))} aria-label={`${axis === 'W' ? 'Width' : 'Height'} sizing`}><option value="fixed">Fixed</option><option value="hug">Hug</option><option value="fill">Fill</option></select>
  </div>;
}
function Hex({ value, set, alpha, setAlpha, label }: { value?: string; set: (hex?: string) => void; alpha?: number; setAlpha: (n?: number) => void; label: string }) {
  const [d, setD] = useState((value || '').replace('#', '').toUpperCase());
  useEffect(() => setD((value || '').replace('#', '').toUpperCase()), [value]);
  return <div className="tx-fill"><span className="tx-sw" style={{ background: value || 'transparent' }} aria-hidden /><input className="tx-hex" value={d} maxLength={6} placeholder="None" onChange={(e) => { const v = e.target.value.replace(/[^0-9a-f]/gi, '').toUpperCase(); setD(v); if (v.length === 6) set('#' + v); }} aria-label={`${label} colour (hex)`} /><label className="tx-alpha"><input type="number" min={0} max={100} value={alpha ?? 100} onChange={(e) => { const n = Math.max(0, Math.min(100, Number(e.target.value) || 0)); setAlpha(n === 100 ? undefined : n); }} aria-label={`${label} opacity`} /><i>%</i></label></div>;
}
function Chips({ palette, value, set }: { palette: { name: string; hex: string }[]; value?: string; set: (hex: string) => void }) {
  return <div className="dp-chips">{palette.map((c) => <button type="button" key={c.hex} className={'dp-chip' + (value?.toUpperCase() === c.hex.toUpperCase() ? ' on' : '')} style={{ background: c.hex }} onClick={() => set(c.hex)} aria-label={`${c.name} ${c.hex}`} title={`${c.name} ${c.hex}`} />)}</div>;
}

/** A ratio as w:h, simplified, from a measured size */
function ratioFrom(w: number, h: number) {
  const W = Math.round(w), H = Math.round(h); if (!W || !H) return undefined;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a); const g = gcd(W, H);
  return `${W / g}:${H / g}`;
}
const ratioNum = (r?: string) => { const [a, b] = (r || '').split(':').map(Number); return a && b ? a / b : undefined; };

export function FramePanel({ look = {}, set, palette, upload, layout, sizing = true, hFill, grid, presets, hasContent, pageColours = [], onMake, measure }: {
  /** The height fills by default (a frame in a grid fills its cell); otherwise it hugs its content */
  hFill?: boolean;
  /** Where it sits on the section's grid (columns and rows spanned), shown with its size */ grid?: React.ReactNode;
  /** Ready-made styles; Fill and Stroke then sit under them in one Style section */ presets?: React.ReactNode;
  look?: FrameLook; set: (l: FrameLook, key?: string) => void; palette: { name: string; hex: string }[]; upload: () => void; pageColours?: string[]; onMake?: () => void;
  /** For a frame that holds content: its alignment and gap (the gap and padding follow the guide's rules unless set) */
  layout?: { align?: BoxAlign; setAlign: (a: BoxAlign | undefined) => void; gap?: number; gapRule: number; setGap: (n?: number) => void; padRule: number; alignGrid: React.ReactNode };
  sizing?: boolean; hasContent?: boolean;
  /** The frame's size on the page right now, for locking its proportions */
  measure?: () => { w: number; h: number } | null;
}) {
  const p = (patch: Partial<FrameLook>, key?: string) => set({ ...look, ...patch }, key);
  // Auto layout, as in Figma: Freeform (off, things stack with the frame's spacing), vertical, horizontal or a grid
  const auto = isAuto(look, layout?.align);
  const flowNow: 'free' | 'col' | 'row' | 'grid' = !auto ? 'free' : look.flow === 'grid' ? 'grid' : look.flow === 'row' || look.flow === 'wrap' ? 'row' : 'col';
  const setFlow = (v: 'free' | 'col' | 'row' | 'grid') => p(v === 'free' ? { auto: false } : { auto: true, flow: v === 'col' ? undefined : v === 'row' ? (look.flow === 'wrap' ? 'wrap' : 'row') : v }, 'flow');
  const spread = flowNow === 'row' ? layout?.align?.x === 'between' : layout?.align?.y === 'between';
  const [picker, setPicker] = useState<'fill' | 'stroke' | null>(null);
  const kind = look.fill?.type || 'none';
  const media = fillMedia(look);
  // Locked proportions: the frame keeps its shape at every window size, its height following its width
  const locked = !!look.ratio && look.ratio !== 'auto';
  const r = ratioNum(look.ratio);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const lookKey = JSON.stringify(look);
  useEffect(() => { if (sizing && measure) { const t = setTimeout(() => setSize(measure()), 30); return () => clearTimeout(t); } }, [sizing, lookKey]); // eslint-disable-line react-hooks/exhaustive-deps
  function toggleLock() {
    const now = measure?.() || size;
    if (locked) {
      // Unlock: keep the height it has now, as a fixed height, so nothing jumps
      return p({ ratio: 'auto', sh: now ? Math.round(now.h) : look.sh }, 'ratio');
    }
    const w = typeof look.sw === 'number' ? look.sw : now?.w, h = typeof look.sh === 'number' ? look.sh : now?.h;
    const ratio = w && h ? ratioFrom(w, h) : undefined;
    if (ratio) p({ ratio, sh: undefined }, 'ratio');
  }
  return <>
    <section className="dp-sec tx" aria-label={auto ? 'Auto layout' : 'Layout'}>
      <p className="dp-h">{auto ? 'Auto layout' : 'Layout'}{layout ? <span className="dp-h-x"><button type="button" className={'tx-ic fp-al' + (auto ? ' on' : '')} onClick={() => setFlow(auto ? 'free' : 'col')} aria-pressed={auto} aria-label={auto ? 'Remove auto layout' : 'Use auto layout'} data-tip={auto ? 'Remove auto layout ⌥⇧A' : 'Use auto layout ⇧A'}><LayoutTemplate {...I} /></button></span> : null}</p>
      {layout ? <><div className="tx-lab">Flow</div>
        <div className="fp-row fp-flow"><Seg value={flowNow} set={setFlow} label="Flow" opts={[['free', 'Freeform', <Shapes key="f" {...I} />], ['col', 'Vertical', <ArrowDown key="v" {...I} />], ['row', 'Horizontal', <ArrowRight key="h" {...I} />], ['grid', 'Grid', <Grid2x2 key="g" {...I} />]]} />
          <button type="button" className={'tx-ic fp-wrap' + (look.flow === 'wrap' && auto ? ' on' : '')} disabled={!auto || (flowNow !== 'row')} onClick={() => p({ flow: look.flow === 'wrap' ? 'row' : 'wrap' })} aria-pressed={look.flow === 'wrap'} aria-label="Wrap onto new rows" data-tip="Wrap"><WrapText {...I} /></button></div></> : null}
      {sizing ? <><div className="tx-lab">{auto || !layout ? 'Resizing' : 'Dimensions'}</div>
        <div className="fp-wh"><SizeField axis="W" value={look.sw} fallback="fill" set={(v) => p({ sw: v, swPct: undefined }, 'sw')} shown={size?.w} />
          <SizeField axis="H" value={locked ? undefined : look.sh} fallback={hFill ? 'fill' : 'hug'} follows={locked} shown={locked ? (typeof look.sw === 'number' && r ? look.sw / r : size?.h) : size?.h}
            set={(v) => {
              if (!locked) return p({ sh: v }, 'sh');
              // Locked: a new height keeps the shape, so the width moves with it
              if (typeof v === 'number' && r) p({ sw: Math.round(v * r), swPct: undefined }, 'sw');
            }} />
          <button type="button" className={'fp-lock' + (locked ? ' on' : '')} onClick={toggleLock} aria-pressed={locked} aria-label={locked ? 'Unlock the proportions' : 'Lock the proportions'} data-tip={locked ? `Proportions locked at ${look.ratio}` : 'Lock aspect ratio'}>{locked ? <Link2 {...I} /> : <Link2Off {...I} />}</button>
        </div></> : null}
      {grid}
      {layout && !auto ? <><div className="tx-lab">Spacing</div><div className="tx-2"><ScaleSelect value={layout.gap} auto={layout.gapRule} set={layout.setGap} label="Space between items" icon={<span className="tx-glyph">↕</span>} /></div></> : null}
      {layout && auto && flowNow !== 'grid' ? <div className="fp-ag">
        <div><div className="tx-lab">Alignment</div>{layout.alignGrid}</div>
        <div><div className="tx-lab">Gap</div>
          {spread ? <div className="fp-auto">Auto</div> : <ScaleSelect value={layout.gap} auto={layout.gapRule} set={layout.setGap} label="Gap between items" />}
          <select className="tx-in fp-gapmode" value={spread ? 'auto' : 'fixed'} onChange={(e) => { const a = layout.align || {}; const ax = flowNow === 'row' ? 'x' : 'y'; layout.setAlign({ ...a, [ax]: e.target.value === 'auto' ? 'between' : 'start' }); }} aria-label="Gap: fixed, or spread the items out (space between)"><option value="fixed">Fixed gap</option><option value="auto">Auto (space between)</option></select>
        </div>
      </div> : null}
      {layout && auto && flowNow === 'grid' ? <div className="fp-ag">
        <div><div className="tx-lab">Grid</div><div className="fp-grid" role="group" aria-label="Columns">
          <button type="button" onClick={() => p({ gridCols: Math.max(1, (look.gridCols || 2) - 1) }, 'gc')} aria-label="Fewer columns"><Minus size={12} strokeWidth={2} aria-hidden /></button>
          <span>{look.gridCols || 2} × Auto</span>
          <button type="button" onClick={() => p({ gridCols: Math.min(12, (look.gridCols || 2) + 1) }, 'gc')} aria-label="More columns"><Plus size={12} strokeWidth={2} aria-hidden /></button></div></div>
        <div><div className="tx-lab">Gap</div>
          <ScaleSelect value={layout.gap} auto={layout.gapRule} set={layout.setGap} label="Gap between columns" icon={<span className="tx-glyph">↔</span>} />
          <ScaleSelect value={look.gapY} auto={layout.gap ?? layout.gapRule} set={(n) => p({ gapY: n }, 'gapY')} label="Gap between rows" icon={<span className="tx-glyph">↕</span>} />
        </div>
      </div> : null}
      {layout && auto && flowNow === 'row' && look.flow === 'wrap' ? <><div className="tx-lab">Gap between rows</div><div className="tx-2"><ScaleSelect value={look.gapY} auto={layout.gap ?? layout.gapRule} set={(n) => p({ gapY: n }, 'gapY')} label="Gap between rows" icon={<span className="tx-glyph">↕</span>} /></div></> : null}
      {auto || !layout ? <><div className="tx-lab">Padding</div>
      <div className="tx-2">
        <ScaleSelect value={look.padX ?? look.pad} auto={layout?.padRule ?? 0} set={(n) => p({ padX: n, pad: undefined }, 'padX')} label="Padding left and right" icon={<span className="tx-glyph">↔</span>} />
        <ScaleSelect value={look.padY ?? look.pad} auto={layout?.padRule ?? 0} set={(n) => p({ padY: n, pad: undefined }, 'padY')} label="Padding top and bottom" icon={<span className="tx-glyph">↕</span>} />
      </div></> : null}
      <label className="fp-check"><input type="checkbox" checked={look.clip ?? !hasContent} onChange={(e) => p({ clip: e.target.checked })} />Clip content</label>
    </section>

    <section className="dp-sec tx" aria-label="Appearance">
      <p className="dp-h">Appearance<span className="dp-h-x"><button type="button" className="tx-ic" onClick={() => p({ opacity: look.opacity === 0 ? undefined : 0 })} aria-label={look.opacity === 0 ? 'Show' : 'Hide'} data-tip={look.opacity === 0 ? 'Show' : 'Hide'}>{look.opacity === 0 ? <EyeOff {...I} /> : <Eye {...I} />}</button></span></p>
      <div className="tx-2 tx-lab"><span>Opacity</span><span>Corner radius</span></div>
      <div className="tx-2"><Num value={look.opacity ?? 100} set={(n) => p({ opacity: n === undefined || n >= 100 ? undefined : n }, 'opacity')} label="Opacity" icon={<span className="tx-glyph">▦</span>} unit="%" max={100} step={5} /><Num value={look.radius} placeholder={0} set={(n) => p({ radius: n || undefined }, 'radius')} label="Corner radius" icon={<Scan size={13} strokeWidth={1.75} aria-hidden />} max={400} /></div>
    </section>

    {presets ? <section className="dp-sec tx" aria-label="Style"><p className="dp-h">Style</p>{presets}</section> : null}
    <section className={'dp-sec tx' + (presets ? ' fp-sub' : '')} aria-label="Fill">
      <p className="dp-h">Fill<span className="dp-h-x">{kind === 'none' ? <button type="button" className="tx-ic" onClick={() => { p({ fill: { type: 'colour', colour: palette[0]?.hex || '#EEEEEE' } }); setPicker('fill'); }} aria-label="Add a fill" data-tip="Add fill"><Plus {...I} /></button> : <button type="button" className="tx-ic" onClick={() => { p({ fill: undefined, fillAlpha: undefined }); setPicker(null); }} aria-label="Remove the fill" data-tip="Remove fill"><Minus {...I} /></button>}</span></p>
      {look.fill ? <button type="button" className={'fp-swbtn' + (picker === 'fill' ? ' on' : '')} onClick={() => setPicker(picker === 'fill' ? null : 'fill')} aria-expanded={picker === 'fill'}>
        <span className="tx-sw" style={{ background: look.fill.type === 'colour' ? look.fill.colour : look.fill.type === 'gradient' ? `linear-gradient(90deg, ${look.fill.stops.map((x) => `${x.colour} ${x.pos}%`).join(', ')})` : '#ddd' }}>{media ? (media.video ? <Video size={11} strokeWidth={2} aria-hidden /> : <ImageIcon size={11} strokeWidth={2} aria-hidden />) : null}</span>
        <span className="fp-swl">{look.fill.type === 'colour' ? look.fill.colour.replace('#', '').toUpperCase() : look.fill.type === 'gradient' ? 'Linear gradient' : media?.video ? 'Video' : 'Image'}</span>
        <span className="fp-swa">{look.fillAlpha ?? 100}%</span>
      </button> : <p className="fp-none">No fill. Add one with +.</p>}
      {picker === 'fill' ? <FillPicker look={look} set={(patch, key) => p(patch, key)} palette={palette} pageColours={pageColours} upload={upload} onMake={onMake} onClose={() => setPicker(null)} /> : null}
    </section>

    <section className={'dp-sec tx' + (presets ? ' fp-sub' : '')} aria-label="Stroke">
      <p className="dp-h">Stroke<span className="dp-h-x">{look.stroke ? <button type="button" className="tx-ic" onClick={() => p({ stroke: undefined, strokeAlpha: undefined })} aria-label="Remove the stroke" data-tip="Remove stroke"><Minus {...I} /></button> : <button type="button" className="tx-ic" onClick={() => p({ stroke: { colour: palette[0]?.hex || '#000000', width: 1 } })} aria-label="Add a stroke" data-tip="Add stroke"><Plus {...I} /></button>}</span></p>
      {look.stroke ? <>
        <button type="button" className={'fp-swbtn' + (picker === 'stroke' ? ' on' : '')} onClick={() => setPicker(picker === 'stroke' ? null : 'stroke')}><span className="tx-sw" style={{ background: look.stroke.colour }} /><span className="fp-swl">{look.stroke.colour.replace('#', '').toUpperCase()}</span><span className="fp-swa">{look.strokeAlpha ?? 100}%</span></button>
        {picker === 'stroke' ? <FillPicker look={look} set={p} palette={palette} pageColours={pageColours} upload={upload} title="Stroke" onClose={() => setPicker(null)} colourOnly={{ hex: look.stroke.colour, alpha: look.strokeAlpha, set: (hex, a) => p({ stroke: { ...look.stroke!, colour: hex }, strokeAlpha: a === undefined || a >= 100 ? undefined : a }, 'sc') }} /> : null}
        <div className="tx-2 tx-lab"><span>Position</span><span>Weight</span></div>
        <div className="tx-2"><select className="tx-in" value={look.strokePos || 'inside'} onChange={(e) => p({ strokePos: e.target.value === 'inside' ? undefined : (e.target.value as 'center' | 'outside') })} aria-label="Stroke position"><option value="inside">Inside</option><option value="center">Center</option><option value="outside">Outside</option></select><Num value={look.stroke.width} set={(n) => p({ stroke: { ...look.stroke!, width: n ?? 1 } }, 'sw')} label="Stroke weight" icon={<span className="tx-glyph">≡</span>} min={0} max={40} /></div>
      </> : null}
    </section>
  </>;
}
