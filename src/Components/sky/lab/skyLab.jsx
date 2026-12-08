import React from 'react';
import PropTypes from 'prop-types';
import {
  Drawer, DrawerContent, DrawerDescription, DrawerTitle,
} from '@ui-sdk/react/drawer';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import {
  Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack, SliderValue,
} from '@ui-sdk/react/slider';
import {
  SegmentedControl, SegmentedControlIndicator, SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Button } from '@ui-sdk/react/button';
import { matchesSheet } from '@ui-sdk/core';
import {
  Aperture, Cloud, CloudRain, Clock, Gauge, Lightbulb, Mountain, RotateCcw, Sparkles, Timer,
  Volume2, Wind, X,
} from 'lucide-react';
import {
  PRESETS, skyLab, useSkyLab,
} from '../weatherState';
import settings, { useSetting } from '../../../lib/settings';
import { sharedThunder } from '../sound/thunder';
import { skyStyle, useSkyStyle } from '../skyStyle';
import { skyFor } from '../skyParams';
import { GENERA } from '../clouds/genus';
import useSkyWeather from '../useSkyWeather';
import { useAutoTier } from '../quality';
import { useSkyPerf } from '../perf/perfStore';
import { checkBudgets, PASS_LABELS } from '../perf/budgets';
import './skyLab.css';

// The Sky lab: a sheet of sliders over the live sky, for trying any
// weather at any hour. Every slider starts at what the city in view has
// now; moving one takes that part over (a dot marks it), and its reset
// hands it back to the city. Opens from the ⋯ menu, with ?lab=1, or
// Shift+L; it never dims or blocks the sky behind it.

const hhmm = (h) => {
  const m = Math.round(h * 60) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const pct = (v) => `${Math.round(v * 100)}%`;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (d) => `${COMPASS[Math.round((((d % 360) + 360) % 360) / 45) % 8]} ${Math.round(d)}°`;
const MOON = ['New', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full',
  'Waning gibbous', 'Last quarter', 'Waning crescent'];
const moonName = (p) => MOON[Math.round(p * 8) % 8];

// one slider: label, value, a dot and a reset while it is overridden
const LabSlider = ({
  name, label, value, min, max, step, format, overridden,
}) => (
  <Field className="lab-field" data-overridden={overridden || undefined}>
    <Slider
      className="lab-slider"
      value={value}
      min={min}
      max={max}
      step={step}
      format={format}
      onValueChange={(next) => skyLab.update({ [name]: next })}
    >
      <div className="lab-row">
        <FieldLabel className="lab-label">
          {label}
          {overridden && <span className="lab-dot" aria-label="(changed)" />}
        </FieldLabel>
        <SliderValue className="lab-value" />
        <button
          type="button"
          className="lab-undo"
          aria-label={`Follow the city's ${label.toLowerCase()} again`}
          disabled={!overridden}
          onClick={() => skyLab.update({ [name]: null })}
        >
          <RotateCcw aria-hidden="true" />
        </button>
      </div>
      <SliderControl className="lab-control">
        <SliderTrack className="lab-track">
          <SliderIndicator className="lab-fill" />
          <SliderThumb className="lab-thumb" />
        </SliderTrack>
      </SliderControl>
    </Slider>
  </Field>
);

LabSlider.propTypes = {
  name: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  value: PropTypes.number.isRequired,
  min: PropTypes.number.isRequired,
  max: PropTypes.number.isRequired,
  step: PropTypes.number.isRequired,
  format: PropTypes.func.isRequired,
  overridden: PropTypes.bool.isRequired,
};

const Group = ({ icon: Icon, title, children }) => (
  <section className="lab-group" aria-label={title}>
    <h3 className="eyebrow lab-group-title">
      <Icon aria-hidden="true" />
      {title}
    </h3>
    <div className="card lab-card">{children}</div>
  </section>
);

Group.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

// a section's heading, marked when what it holds is still being worked on
const GroupTitle = ({ icon: Icon, title, experimental = false }) => (
  <h3 className="eyebrow lab-group-title">
    <Icon aria-hidden="true" />
    {title}
    {experimental && <span className="lab-badge">Experimental</span>}
  </h3>
);

GroupTitle.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  experimental: PropTypes.bool,
};

// a row of choices, as the segmented controls elsewhere in the lab
const Choice = ({
  label, value, options, onChange,
}) => (
  <SegmentedControl
    aria-label={label}
    className="theme-control lab-quality"
    value={value}
    onValueChange={(next) => { if (next) onChange(next); }}
  >
    <SegmentedControlIndicator className="theme-indicator" />
    {options.map(([v, l]) => (
      <SegmentedControlItem key={v} value={v}>{l}</SegmentedControlItem>
    ))}
  </SegmentedControl>
);

Choice.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(PropTypes.arrayOf(PropTypes.string)).isRequired,
  onChange: PropTypes.func.isRequired,
};

const SkyLab = () => {
  const auto = useAutoTier();
  const perf = useSkyPerf();
  const perfRows = checkBudgets(perf.times, perf.tier);
  const lab = useSkyLab();
  const city = useSkyWeather();
  const scene = useSetting(settings.skyScene);
  const glow = useSetting(settings.skyGlow);
  const sound = useSetting(settings.skySound);
  const lamps = useSetting(settings.skyLamps);
  const style = useSkyStyle();

  // ?lab=1 opens it; Shift+L toggles it (not while typing) when Sky lab is on in Settings
  React.useEffect(() => {
    if (new URLSearchParams(window.location.search).get('lab') === '1') skyLab.setOpen(true);
    const key = (e) => {
      const typing = e.target.closest?.('input:not([type=range]), textarea, [contenteditable]');
      // the shortcut is on with the Labs setting; ?lab=1 always works
      const enabled = settings.skyLab.get().value === 'on';
      if (enabled && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyL' && !typing) {
        skyLab.setOpen(!skyLab.get().open);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // a side panel on a wide screen, a bottom sheet on a phone
  const [side, setSide] = React.useState('right');
  // (a narrow window too, touch or not: a side panel there hides the sky)
  React.useEffect(() => {
    if (lab.open) setSide(matchesSheet() || window.innerWidth < 640 ? 'bottom' : 'right');
  }, [lab.open]);

  // what each slider shows: the override, or the city's own value now
  const { set } = lab;
  const cityHour = (() => {
    const m = /(\d{1,2}):(\d{2})/.exec(city?.localTime || '');
    return m ? Number(m[1]) + Number(m[2]) / 60 : 12;
  })();
  const look = skyFor(set.code ?? city?.code ?? 1000, true);
  const v = (key, fallback) => set[key] ?? fallback;
  const slider = (name, label, fallback, min, max, step, format) => (
    <LabSlider
      name={name}
      label={label}
      value={Math.min(max, Math.max(min, v(name, fallback)))}
      min={min}
      max={max}
      step={step}
      format={format}
      overridden={set[name] != null}
    />
  );
  const changed = Object.keys(set).filter((k) => k !== 'tier').length;

  return (
    <Drawer
      open={lab.open}
      onOpenChange={(open) => skyLab.setOpen(open)}
      side={side}
      modal={false}
      snapPoints={side === 'bottom' ? [0.5, 0.92] : undefined}
    >
      <DrawerContent className="lab-sheet" data-side={side} initialFocus="content">
        {side === 'bottom' && <div className="lab-grip" aria-hidden="true" />}
        <header className="lab-header">
          <div>
            <DrawerTitle className="lab-title">Sky lab</DrawerTitle>
            <DrawerDescription className="lab-sub">
              {changed
                ? `${changed} setting${changed > 1 ? 's' : ''} changed; the rest follows the city`
                : 'Following the city in view'}
            </DrawerDescription>
          </div>
          <div className="lab-actions">
            <Button
              className="pill-button lab-reset"
              disabled={!changed}
              onClick={() => skyLab.reset()}
            >
              <RotateCcw aria-hidden="true" />
              Reset
            </Button>
            <Button className="icon-button lab-close" aria-label="Close Sky lab" onClick={() => skyLab.setOpen(false)}>
              <X aria-hidden="true" />
            </Button>
          </div>
        </header>

        <div className="lab-body">
          <section className="lab-group" aria-label="Presets">
            <h3 className="eyebrow lab-group-title">
              <Sparkles aria-hidden="true" />
              Presets
            </h3>
            <div className="lab-presets">
              {PRESETS.map((p) => (
                <Button
                  key={p.id}
                  className="lab-chip"
                  aria-pressed={lab.preset === p.id}
                  onClick={() => skyLab.preset(p.id)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          </section>

          <Group icon={Clock} title="Time">
            {slider('hour', 'Time of day', cityHour, 0, 23.99, 0.25, hhmm)}
            {slider('moon', 'Moon', 0.5, 0, 1, 0.01, moonName)}
          </Group>

          <Group icon={CloudRain} title="Sky">
            {slider('cover', 'Cloud cover', look.cover, 0, 1, 0.01, pct)}
            {slider('dark', 'Cloud darkness', look.dark, 0, 1, 0.01, pct)}
            {slider('rain', 'Rain', look.rain, 0, 1, 0.01, pct)}
            {slider('snow', 'Snow', look.snow, 0, 1, 0.01, pct)}
            {slider('fog', 'Fog', look.fog, 0, 1, 0.01, pct)}
            {slider('storm', 'Lightning', look.storm, 0, 1, 0.01, pct)}
          </Group>

          <Group icon={Wind} title="Wind and air">
            {slider('wind', 'Wind', city?.wind ?? 10, 0, 100, 1, (x) => `${Math.round(x)} km/h`)}
            {slider('gust', 'Gusts', city?.gusts ?? 15, 0, 140, 1, (x) => `${Math.round(x)} km/h`)}
            {slider('windDeg', 'From', city?.windDeg ?? 270, 0, 359, 1, compass)}
            {slider('temp', 'Temperature', city?.temperature ?? 15, -25, 45, 0.5, (x) => `${Math.round(x)}°C`)}
            {slider('humidity', 'Humidity', city?.humidity ?? 70, 5, 100, 1, (x) => `${Math.round(x)}%`)}
          </Group>

          <section className="lab-group" aria-label="Cloud type">
            <h3 className="eyebrow lab-group-title">
              <Cloud aria-hidden="true" />
              Cloud type
            </h3>
            <div className="lab-presets">
              {[['weather', 'The weather\u2019s'], ...Object.entries(GENERA).map(([id, g]) => [id, g.label])].map(([id, label]) => (
                <Button
                  key={id}
                  className="lab-chip"
                  aria-pressed={(set.genus ?? 'weather') === id}
                  onClick={() => skyLab.update({ genus: id === 'weather' ? null : id })}
                >
                  {label}
                </Button>
              ))}
            </div>
            <p className="lab-note">The weather picks its own clouds by the hour: a morning mackerel sky, the afternoon&rsquo;s cumulus, cirrus at sunset.</p>
          </section>

          <section className="lab-group" aria-label="Scene">
            <GroupTitle icon={Mountain} title="Scene" experimental={scene === 'land'} />
            <Choice
              label="Scene"
              value={scene}
              options={[['sky', 'Sky only'], ['land', 'Sky and land']]}
              onChange={(next) => settings.skyScene.set(next)}
            />
            {scene === 'land' && (
              <Choice
                label="Land"
                value={set.land ?? 'city'}
                options={[['city', 'City'], ['sea', 'Sea'], ['hills', 'Hills'], ['plain', 'Plain']]}
                onChange={(next) => skyLab.update({ land: next === 'city' ? null : next })}
              />
            )}
            <p className="lab-note">
              {scene === 'land'
                ? 'The sky over the land and water: City follows the land around the city, the sea on a coast, else hills or plains. Still being worked on.'
                : 'The sky alone, the horizon just below the screen. Kept on this device.'}
            </p>
          </section>

          <section className="lab-group" aria-label="Light pollution">
            <GroupTitle icon={Lightbulb} title="Light pollution" />
            <Choice
              label="Light pollution"
              value={glow}
              options={[['dark', 'Dark sky'], ['rural', 'Rural'], ['suburb', 'Suburb'], ['city', 'City']]}
              onChange={(next) => settings.skyGlow.set(next)}
            />
            {glow !== 'dark' && (
              <Choice
                label="Street lights"
                value={lamps}
                options={[['sodium', 'Sodium'], ['mixed', 'Mixed'], ['led', 'LED']]}
                onChange={(next) => settings.skyLamps.set(next)}
              />
            )}
            <p className="lab-note">
              The city&rsquo;s light at night, on the clouds and low in the sky. It washes out the
              faint stars and the Milky Way: from a dark site the sky is full of them, from a city
              only the brightest show. Sodium lamps glow amber, LEDs a cool white. Kept on this
              device.
            </p>
          </section>

          <section className="lab-group" aria-label="Sound">
            <GroupTitle icon={Volume2} title="Sound" />
            <Choice
              label="Thunder"
              value={sound}
              options={[['off', 'Off'], ['on', 'On']]}
              onChange={(next) => {
                // (started from this click: the browser's rule for sound)
                if (next === 'on') sharedThunder().start();
                settings.skySound.set(next);
              }}
            />
            <p className="lab-note">
              Thunder after each lightning flash, made on this device. It comes about three
              seconds per kilometre after the flash: a crack and a long rumble when the storm is
              close, a low growl from far off. Off unless you turn it on. Kept on this device.
            </p>
          </section>

          <section className="lab-group" aria-label="Render effects">
            <GroupTitle icon={Aperture} title="Render effects" experimental />
            <Choice
              label="Render effect"
              value={style}
              options={[['clean', 'Clean'], ['film', 'Film grain'], ['halftone', 'Halftone']]}
              onChange={(next) => skyStyle.set(next)}
            />
            <p className="lab-note">
              How the sky is printed: clean; the grain and matte of a photograph on film; or
              one ink in dots on cream paper, as a magazine plate. Kept on this device.
            </p>
          </section>

          <section className="lab-group" aria-label="Quality">
            <h3 className="eyebrow lab-group-title">
              <Gauge aria-hidden="true" />
              Quality
            </h3>
            <SegmentedControl
              aria-label="Quality"
              className="theme-control lab-quality"
              value={set.tier ?? 'auto'}
              onValueChange={(next) => { if (next) skyLab.update({ tier: next === 'auto' ? null : next }); }}
            >
              <SegmentedControlIndicator className="theme-indicator" />
              {['auto', 'low', 'lite', 'mid', 'high'].map((t) => (
                <SegmentedControlItem key={t} value={t}>
                  {t[0].toUpperCase() + t.slice(1)}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            <p className="lab-note">
              {`Auto is on ${auto} for this device. `}
              Low paints the sky without the atmosphere and clouds; lite keeps them, coarser.
              The scene rebuilds on change.
            </p>
          </section>

          <section className="lab-group" aria-label="GPU time">
            <h3 className="eyebrow lab-group-title">
              <Timer aria-hidden="true" />
              GPU time
            </h3>
            {perfRows.length ? (
              <table className="lab-perf">
                <thead>
                  <tr>
                    <th scope="col">Pass</th>
                    <th scope="col">ms</th>
                    <th scope="col">{`Budget (${perf.tier})`}</th>
                  </tr>
                </thead>
                <tbody>
                  {perfRows.map((r) => (
                    <tr key={r.pass} className={`${r.over ? 'is-over' : ''}${r.pass === 'total' ? ' is-total' : ''}`}>
                      <th scope="row">{PASS_LABELS[r.pass] ?? 'Total'}</th>
                      <td>{r.ms.toFixed(2)}</td>
                      <td>{r.budget ? r.budget.toFixed(1) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="lab-note">
                {perf.times === null && perf.tier
                  ? 'This browser can’t time the GPU (no timer queries). Desktop Chrome or Edge can.'
                  : 'Measuring…'}
              </p>
            )}
            <p className="lab-note">
              Per run of each pass, against the sky briefs’ budgets. The sky itself is redrawn
              about 20 times a second; rain, snow and the glass every frame.
            </p>
          </section>
        </div>
      </DrawerContent>
    </Drawer>
  );
};

export default SkyLab;
