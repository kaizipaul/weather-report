import React from 'react';
import PropTypes from 'prop-types';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import {
  SegmentedControl, SegmentedControlIndicator, SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import settings, {
  GLASS_PRESETS, LEVELS, useFlag, useSetting,
} from '../../lib/settings';
import useMediaQuery, { DESKTOP } from '../../hooks/useMediaQuery';
import './settings.css';

const STYLES = [
  {
    value: 'ambient',
    name: 'A · Ambient',
    detail: 'The sky is the hero; the essentials sit in a corner.',
  },
  {
    value: 'studio',
    name: 'B · Studio',
    detail: 'Every detail on glass panels, for a wall display.',
  },
];

const SURFACES = [
  {
    value: 'frosted',
    name: 'Frosted cards',
    badge: 'Default',
    detail: 'The app’s own cards with full screen corners. Light and dark, on every device.',
  },
  {
    value: 'glass',
    name: 'Liquid glass',
    detail: 'Panels bend and magnify the sky. Best on a fast computer.',
  },
];

const LEVEL_LABELS = {
  off: 'Off', min: 'Min', medium: 'Medium', max: 'Max',
};
const LEVEL_OPTIONS = LEVELS.map((value) => ({ value, label: LEVEL_LABELS[value] }));
const TINTS = [
  { value: 'glass', label: 'Glass' },
  { value: 'theme', label: 'Follow theme' },
];
const ENGINES = [
  { value: 'sky', label: 'Sky' },
  { value: 'browser', label: 'Browser' },
];

const GLASS_ROWS = [
  { key: 'glassBend', title: 'Bend', detail: 'How hard the edges bend the sky. Off is easiest on slow computers.' },
  { key: 'glassFrost', title: 'Frost', detail: 'Blur behind the glass. More frost reads better over busy skies.' },
  { key: 'glassDispersion', title: 'Dispersion', detail: 'The rainbow split along the edges.' },
  { key: 'glassZoom', title: 'Zoom', detail: 'Magnifies the sky through the middle of each panel.' },
];

const RATES = [
  { value: '30', label: '30 s' },
  { value: '60', label: '1 min' },
  { value: '300', label: '5 min' },
];

// A small drawing of each full screen style, so the choice reads at a glance.
const StylePreview = ({ style }) => (
  <span className={`style-preview is-${style}`} aria-hidden="true">
    {style === 'ambient' ? (
      <>
        <span className="sp-temp">27°</span>
        <span className="sp-card" />
      </>
    ) : (
      <>
        <span className="sp-hero">8°</span>
        <span className="sp-tiles">{[0, 1, 2, 3].map((n) => <i key={n} />)}</span>
        <span className="sp-band" />
      </>
    )}
  </span>
);

StylePreview.propTypes = { style: PropTypes.oneOf(['ambient', 'studio']).isRequired };

// a whole day takes 48, 24 or 12 seconds
const PACES = [
  { value: 'slow', label: 'Slow' },
  { value: 'normal', label: 'Normal' },
  { value: 'fast', label: 'Fast' },
];

// One row with a title, a line of explanation and a segmented choice
const Choice = ({
  id, title, detail, value, options, onChange,
}) => (
  <li className="setting-row">
    <span className="setting-text">
      <span className="setting-title" id={id}>{title}</span>
      <span className="setting-detail">{detail}</span>
    </span>
    <SegmentedControl
      aria-labelledby={id}
      className="rate-control is-auto"
      value={value}
      onValueChange={(next) => { if (next) onChange(next); }}
    >
      <SegmentedControlIndicator className="rate-indicator" />
      {options.map((o) => (
        <SegmentedControlItem key={o.value} value={o.value}>
          {o.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  </li>
);

Choice.propTypes = {
  id: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  detail: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  options: PropTypes.arrayOf(PropTypes.shape({
    value: PropTypes.string.isRequired,
    label: PropTypes.string.isRequired,
  })).isRequired,
  onChange: PropTypes.func.isRequired,
};

// Liquid Glass, tuned to the device: a preset, then each setting on its own
const GlassSettings = () => {
  const values = {
    glassBend: useSetting(settings.glassBend),
    glassFrost: useSetting(settings.glassFrost),
    glassDispersion: useSetting(settings.glassDispersion),
    glassZoom: useSetting(settings.glassZoom),
  };
  const tint = useSetting(settings.glassTint);
  const engine = useSetting(settings.glassEngine);
  const preset = GLASS_PRESETS.find((p) => (
    Object.entries(p.values).every(([key, v]) => values[key] === v)
  ));
  const apply = (id) => {
    const picked = GLASS_PRESETS.find((p) => p.id === id);
    Object.entries(picked.values).forEach(([key, v]) => settings[key].set(v));
  };

  return (
    <ul className="card settings-list">
      <Choice
        id="glass-preset"
        title="Preset"
        detail={preset ? preset.detail : 'Custom: your own mix.'}
        value={preset ? preset.id : ''}
        options={GLASS_PRESETS.map((p) => ({ value: p.id, label: p.name }))}
        onChange={apply}
      />
      {GLASS_ROWS.map((row) => (
        <Choice
          key={row.key}
          id={`glass-${row.key}`}
          title={row.title}
          detail={row.detail}
          value={values[row.key]}
          options={LEVEL_OPTIONS}
          onChange={(next) => settings[row.key].set(next)}
        />
      ))}
      <Choice
        id="glass-tint"
        title="Tint"
        detail="Glass stays clear grey in light and dark; Follow theme matches the app."
        value={tint}
        options={TINTS}
        onChange={(next) => settings.glassTint.set(next)}
      />
      <Choice
        id="glass-engine"
        title="Drawn by"
        detail={engine === 'sky'
          ? 'Sky: bent in the same pass that paints the sky. Smoothest.'
          : 'Browser: backdrop filters. Can stutter on some graphics chips.'}
        value={engine}
        options={ENGINES}
        onChange={(next) => settings.glassEngine.set(next)}
      />
    </ul>
  );
};

// One on/off setting: a title, a line of explanation, and a switch.
// The whole row is the label, so a click anywhere on it flips the switch.
const Toggle = ({ preference, title, detail }) => {
  const on = useFlag(preference);
  return (
    <li>
      {/* the switch is a button inside the label, which names it */}
      {/* eslint-disable-next-line jsx-a11y/label-has-associated-control */}
      <label className="setting-row">
        <span className="setting-text">
          <span className="setting-title">{title}</span>
          <span className="setting-detail">{detail}</span>
        </span>
        <Switch
          className="switch"
          checked={on}
          onCheckedChange={(next) => preference.set(next ? 'on' : 'off')}
        >
          <SwitchThumb className="switch-thumb" />
        </Switch>
      </label>
    </li>
  );
};

Toggle.propTypes = {
  preference: PropTypes.shape({ set: PropTypes.func.isRequired }).isRequired,
  title: PropTypes.string.isRequired,
  detail: PropTypes.string.isRequired,
};

const Group = ({ id, title, children }) => (
  <section className="settings-group" aria-labelledby={id}>
    <h2 id={id} className="eyebrow settings-group-title">{title}</h2>
    {children}
  </section>
);

Group.propTypes = {
  id: PropTypes.string.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

const Labs = () => (
  <Group id="settings-labs" title="Labs">
    <ul className="card settings-list">
      <Toggle
        preference={settings.skyLab}
        title="Sky lab"
        detail="Adds Sky lab to the menu: tools for trying out the sky scene."
      />
    </ul>
  </Group>
);

const Settings = () => {
  const isDesktop = useMediaQuery(DESKTOP);
  const style = useSetting(settings.fullscreenStyle);
  const rate = useSetting(settings.slideshowEvery);
  const pace = useSetting(settings.scrubPace);
  const surface = useSetting(settings.fsSurface);

  return (
    <section className="settings-page">
      <h1 className="page-title">Settings</h1>

      <Group id="settings-scrub" title="Scrub the day">
        <ul className="card settings-list">
          <Choice
            id="scrub-pace"
            title="Playback speed"
            detail="How fast Play runs through the next 24 hours, on a city’s details and in full screen."
            value={pace}
            options={PACES}
            onChange={(next) => settings.scrubPace.set(next)}
          />
        </ul>
      </Group>

      {isDesktop && (
        <>
          <Group id="settings-fullscreen" title="Full screen">
            <p className="settings-lede">How a city looks when you open it full screen from its details.</p>
            <RadioGroup
              className="style-choices"
              aria-labelledby="settings-fullscreen"
              value={style}
              onValueChange={(next) => settings.fullscreenStyle.set(next)}
            >
              {STYLES.map((s) => (
                // the radio is a button inside the label, which names it
                // eslint-disable-next-line jsx-a11y/label-has-associated-control
                <label key={s.value} className="style-choice">
                  <Radio className="style-radio" value={s.value} />
                  <StylePreview style={s.value} />
                  <span className="setting-title">{s.name}</span>
                  <span className="setting-detail">{s.detail}</span>
                </label>
              ))}
            </RadioGroup>
          </Group>

          <Group id="settings-surfaces" title="Full screen surfaces">
            <p className="settings-lede">What the panels are made of. Pick what your screen and browser handle well.</p>
            <RadioGroup
              className="style-choices"
              aria-labelledby="settings-surfaces"
              value={surface}
              onValueChange={(next) => settings.fsSurface.set(next)}
            >
              {SURFACES.map((s) => (
                // the radio is a button inside the label, which names it
                // eslint-disable-next-line jsx-a11y/label-has-associated-control
                <label key={s.value} className="style-choice">
                  <Radio className="style-radio" value={s.value} />
                  <span className={`style-preview is-${s.value}`} aria-hidden="true">
                    <span className="sp-panel" />
                  </span>
                  <span className="setting-title">
                    {s.name}
                    {s.badge && <span className="setting-badge">{` · ${s.badge}`}</span>}
                  </span>
                  <span className="setting-detail">{s.detail}</span>
                </label>
              ))}
            </RadioGroup>
            {surface === 'glass' && <GlassSettings />}
          </Group>

          <Group id="settings-slideshow" title="Slideshow">
            <div className="card settings-list">
              <div className="setting-row">
                <span className="setting-text">
                  <span className="setting-title" id="slideshow-rate">Next city every</span>
                  <span className="setting-detail">Opens from the ⋯ menu beside My Locations.</span>
                </span>
                <SegmentedControl
                  aria-labelledby="slideshow-rate"
                  className="rate-control"
                  value={rate}
                  onValueChange={(next) => { if (next) settings.slideshowEvery.set(next); }}
                >
                  <SegmentedControlIndicator className="rate-indicator" />
                  {RATES.map((r) => (
                    <SegmentedControlItem key={r.value} value={r.value}>
                      {r.label}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
              </div>
            </div>
          </Group>

          <Group id="settings-screens" title="Big screens · full screen and slideshow">
            <ul className="card settings-list">
              <Toggle
                preference={settings.dimAtNight}
                title="Dim after sunset"
                detail="Lowers the brightness once it’s night in that city."
              />
              <Toggle
                preference={settings.protectScreen}
                title="Protect the screen"
                detail="Shifts the text a few pixels now and then, so nothing burns in."
              />
              <Toggle
                preference={settings.hideIdle}
                title="Hide controls when idle"
                detail="Buttons fade out until the mouse moves."
              />
            </ul>
          </Group>
        </>
      )}

      <Labs />

      {!isDesktop && (
        <p className="muted settings-note">Full screen and the slideshow are on the desktop app.</p>
      )}
    </section>
  );
};

export default Settings;
