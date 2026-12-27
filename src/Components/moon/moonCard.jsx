import React, { useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { ChevronRight, Moon } from 'lucide-react';
import useNow from '../../hooks/useNow';
import { moonFacts } from '../sky/celestial/moonFacts';
import MoonDisc from './moonDisc';
import MoonDrawer from './moonDrawer';
import { daysBetween, timeOf } from './moonFormat';
import './moon.css';

// what's coming: the full moon, and whether it is a supermoon
export const fullNote = (facts, now, utcOffset = 0) => {
  const extra = facts.superFull ? ' · a supermoon' : '';
  if (facts.name === 'Full moon') return facts.supermoon ? 'A supermoon tonight' : 'Full moon tonight';
  const n = daysBetween(now, facts.nextFull, utcOffset);
  if (n <= 0) return `Full tonight${extra}`;
  if (n === 1) return `Full tomorrow${extra}`;
  return `Full in ${n} days${extra}`;
};

// The Moon tile: tonight's moon as the city sees it (textured, turned and
// lit as in the sky), how much of it is lit, and when it rises and sets.
// Two tiles wide; tapping it opens the drawer with the fortnight round it.
const MoonCard = ({
  place = '', lat, lon, utcOffset = 0,
}) => {
  const [open, setOpen] = useState(false);
  const cardRef = useRef(null);
  // (to the minute: rising and setting need no finer)
  const minute = Math.floor(useNow(60000) / 60000) * 60000;
  const facts = useMemo(() => moonFacts({
    ms: minute, lat, lon, utcOffset,
  }), [minute, lat, lon, utcOffset]);
  const pct = Math.round(facts.lit * 100);
  const o = facts.orientation;

  return (
    <>
      <button
        ref={cardRef}
        type="button"
        className="card stat-card moon-card"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Moon: ${facts.name}, ${pct}% lit. Show moon details`}
      >
        <span className="stat-card-title">
          <Moon aria-hidden="true" />
          Moon
          <ChevronRight className="moon-card-more" aria-hidden="true" />
        </span>
        <span className="moon-card-body">
          <MoonDisc
            size={96}
            phase={facts.phase}
            north={Math.atan2(o.north[0], o.north[1])}
            lit={Math.atan2(o.lit[0], o.lit[1])}
            libration={facts.libration}
            label={`${facts.name}, ${pct}% lit`}
            className="moon-card-disc"
          />
          <span className="moon-card-text">
            <span className="tile-value stat-value">{`${pct}%`}</span>
            <span className="tile-sub moon-card-name">{facts.name}</span>
            <span className="moon-card-times">
              <span>{`Rise ${timeOf(facts.rise, utcOffset)}`}</span>
              <span>{`Set ${timeOf(facts.set, utcOffset)}`}</span>
            </span>
          </span>
        </span>
        <span className="tile-note stat-note">{fullNote(facts, minute, utcOffset)}</span>
      </button>
      <MoonDrawer
        open={open}
        onOpenChange={setOpen}
        place={place}
        lat={lat}
        lon={lon}
        utcOffset={utcOffset}
        cardDisc={() => cardRef.current?.querySelector('canvas') ?? null}
      />
    </>
  );
};

MoonCard.propTypes = {
  place: PropTypes.string,
  lat: PropTypes.number.isRequired,
  lon: PropTypes.number.isRequired,
  // the city's clock, in minutes ahead of UTC
  utcOffset: PropTypes.number,
};

export default MoonCard;
