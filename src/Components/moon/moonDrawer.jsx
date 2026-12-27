import React, {
  useEffect, useMemo, useRef, useState,
} from 'react';
import PropTypes from 'prop-types';
import {
  Drawer, DrawerBackdrop, DrawerContent, DrawerDescription, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { Button } from '@ui-sdk/react/button';
import { matchesSheet } from '@ui-sdk/core';
import { RotateCcw, X } from 'lucide-react';
import {
  moonAt, moonDistance, moonFacts, moonLibration,
} from '../sky/celestial/moonFacts';
import { moonEphemeris } from '../sky/celestial/moonPosition';
import { illumination } from '../sky/celestial/moonPhase';
import MoonDisc from './moonDisc';
import MoonRuler, { SPAN } from './moonRuler';
import { dateOf, dayOf, timeOf } from './moonFormat';
import { growMoon, shrinkMoon } from './moonGrow';

const DAY = 86400000;
const MEAN_KM = 384400;
const DISC = 196;
// in a phone's sheet: smaller, and more so on a short screen, so that the
// facts under it show too
const sheetDisc = () => (window.innerHeight < 750 ? 116 : 164);

// a spring that follows the finger, as the city sheet's does (cityDrawer.jsx)
const PHYSICS = { response: 0.42, momentumDampingRatio: 0.95 };

const sideNow = () => (matchesSheet() ? 'bottom' : 'right');

// the days on the ruler: their labels, how much moon each night has, and
// where the phase turns a quarter between them
export const rulerDays = (base, utcOffset) => {
  const phases = [];
  const days = [];
  for (let k = -SPAN; k <= SPAN; k += 1) {
    const ms = base + k * DAY;
    phases.push(moonEphemeris(ms).phase);
    const local = new Date(ms + utcOffset * 60000);
    const dom = local.getUTCDate();
    days.push({
      key: String(k),
      dom,
      month: local.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' }).toUpperCase(),
      lit: illumination(phases[phases.length - 1]),
    });
  }
  const marks = [];
  for (let i = 1; i < phases.length; i += 1) {
    const a = phases[i - 1];
    const b = phases[i] < a ? phases[i] + 1 : phases[i];
    const q = Math.floor(a * 4);
    if (Math.floor(b * 4) !== q) {
      const at = i - 1 + ((q + 1) / 4 - a) / (b - a) - SPAN;
      marks.push({ at: Math.round(at * 100) / 100, quarter: (q + 1) % 4 });
    }
  }
  const near = (k) => marks.some((m) => Math.abs(m.at - k) < 0.6);
  return {
    marks,
    days: days.map((d, i) => {
      const k = i - SPAN;
      let label = '';
      if (k === 0) label = 'TODAY';
      else if (near(k)) label = '';
      else if (d.dom === 1) label = d.month;
      else if (d.dom % 2 === 0) label = String(d.dom);
      return {
        key: d.key, label, major: k === 0 || d.dom === 1, lit: d.lit,
      };
    }),
  };
};

const Fact = ({ label, value, sub = null }) => (
  <div className="moon-fact">
    <p className="moon-fact-label">{label}</p>
    <p className="moon-fact-value">{value}</p>
    {sub && <p className="moon-fact-sub">{sub}</p>}
  </div>
);

Fact.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  sub: PropTypes.string,
};

// The Moon drawer: tonight's moon, large, and what it is doing; the ruler
// takes it a fortnight either way. Only the drawer moves: the sky behind
// stays on tonight. `cardDisc` finds the card's own moon, which this one grows
// out of and goes back into.
const MoonDrawer = ({
  open, onOpenChange, place = '', lat, lon, utcOffset = 0, cardDisc = () => null,
}) => {
  // (the day the drawer opened on: the ruler counts from it)
  const [base, setBase] = useState(() => Date.now());
  const [pos, setPos] = useState(0);
  // (while the tape is held, the disc draws quick and soft)
  const [dragging, setDragging] = useState(false);
  const [side, setSide] = useState(sideNow);
  const [disc, setDisc] = useState(DISC);
  useEffect(() => {
    if (!open) return;
    setBase(Date.now());
    setPos(0);
    const from = sideNow();
    setSide(from);
    setDisc(from === 'bottom' ? sheetDisc() : DISC);
  }, [open]);

  const sel = Math.round(pos);
  const selMs = base + sel * DAY;
  // (kept as it closes, so that it doesn't slide away empty)
  const lastFacts = useRef(null);
  const facts = useMemo(
    () => (open ? moonFacts({
      ms: selMs, lat, lon, utcOffset,
    }) : lastFacts.current),
    [open, selMs, lat, lon, utcOffset],
  );
  lastFacts.current = facts;

  const sheetRef = useRef(null);
  const heroRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    // (the frame after it is laid out, sliding in)
    const frame = requestAnimationFrame(() => {
      const sheet = sheetRef.current;
      const hero = heroRef.current;
      if (sheet && hero) growMoon(cardDisc(), hero, sheet, sheet.dataset.side);
    });
    return () => cancelAnimationFrame(frame);
    // (cardDisc only looks the card up: a new one is no reason to fly again)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const change = (next) => {
    // (only tonight's moon is the card's)
    if (!next && sel === 0) shrinkMoon(cardDisc(), heroRef.current);
    onOpenChange(next);
  };
  const ruler = useMemo(() => rulerDays(base, utcOffset), [base, utcOffset]);
  // the disc follows the drag smoothly, between days too: its phase, its
  // wobble, its size (nearer is larger) and how it hangs
  const moving = base + pos * DAY;
  const look = useMemo(() => {
    const at = moonAt(moving, lat, lon);
    const o = at.orientation;
    return {
      phase: at.phase,
      north: Math.atan2(o.north[0], o.north[1]),
      lit: Math.atan2(o.lit[0], o.lit[1]),
      libration: moonLibration(moving),
      scale: MEAN_KM / moonDistance(moving),
    };
  }, [moving, lat, lon]);

  const when = sel === 0 ? 'Tonight' : dateOf(selMs, utcOffset);
  const dayText = sel === 0
    ? `Today · ${dateOf(selMs, utcOffset)}`
    : `${dateOf(selMs, utcOffset)} · ${sel > 0 ? '+' : ''}${sel} day${Math.abs(sel) === 1 ? '' : 's'}`;
  const pct = facts ? Math.round(facts.lit * 100) : 0;

  return (
    <Drawer
      open={open}
      onOpenChange={change}
      side={side}
      driver="pointer"
      physics={PHYSICS}
    >
      {side === 'bottom' && <DrawerBackdrop className="moon-backdrop" />}
      <DrawerContent className="moon-sheet" data-side={side} ref={sheetRef}>
        {side === 'bottom' && <div className="moon-grip" aria-hidden="true" />}
        <header className="moon-header">
          <div>
            <DrawerTitle className="moon-title">Moon</DrawerTitle>
            <DrawerDescription className="moon-sub">{place ? `${place} · ${when}` : when}</DrawerDescription>
          </div>
          <Button className="icon-button moon-close" aria-label="Close" onClick={() => change(false)}>
            <X aria-hidden="true" />
          </Button>
        </header>

        {facts && (
          <div className="moon-body">
            <figure className="moon-hero">
              <span
                ref={heroRef}
                className="moon-hero-disc"
                style={{ '--glow': (0.05 + 0.3 * illumination(look.phase)).toFixed(3), scale: look.scale.toFixed(3) }}
              >
                <MoonDisc
                  size={disc}
                  phase={look.phase}
                  north={look.north}
                  lit={look.lit}
                  libration={look.libration}
                  label={`${facts.name}, ${pct}% lit`}
                  quick={dragging || pos !== sel}
                />
              </span>
              <figcaption className="moon-hero-text">
                <span className="moon-hero-name">{facts.name}</span>
                <span className="moon-hero-sub">{`${pct}% lit · ${facts.age.toFixed(1)} days old`}</span>
                {facts.supermoon && <span className="moon-chip">Supermoon</span>}
              </figcaption>
            </figure>

            <div className="moon-facts">
              <Fact label="Moonrise" value={timeOf(facts.rise, utcOffset)} />
              <Fact label="Moonset" value={timeOf(facts.set, utcOffset)} />
              <Fact
                label="Next full"
                value={dayOf(facts.nextFull, selMs, utcOffset)}
                sub={facts.superFull ? 'A supermoon' : null}
              />
              <Fact label="Next new" value={dayOf(facts.nextNew, selMs, utcOffset)} />
              <div className="moon-fact moon-fact-wide">
                <p className="moon-fact-label">Distance</p>
                <p className="moon-fact-value">{`${Math.round(facts.km).toLocaleString()} km`}</p>
              </div>
            </div>
          </div>
        )}
        {/* (pinned under the scrolling facts: always in reach) */}
        {facts && (
          <div className="moon-days">
            <div className="moon-days-row">
              <p className="moon-days-label">{dayText}</p>
              {sel !== 0 && (
                <Button className="pill-button moon-today" onClick={() => setPos(0)}>
                  <RotateCcw aria-hidden="true" />
                  Today
                </Button>
              )}
            </div>
            <MoonRuler
              value={pos}
              onChange={setPos}
              days={ruler.days}
              marks={ruler.marks}
              valueText={dayText}
              onDragChange={setDragging}
            />
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
};

MoonDrawer.propTypes = {
  open: PropTypes.bool.isRequired,
  onOpenChange: PropTypes.func.isRequired,
  place: PropTypes.string,
  lat: PropTypes.number.isRequired,
  lon: PropTypes.number.isRequired,
  utcOffset: PropTypes.number,
  cardDisc: PropTypes.func,
};

export default MoonDrawer;
