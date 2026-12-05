import React from 'react';
import PropTypes from 'prop-types';
import {
  CodeXml, Database, ExternalLink, Layers, RefreshCw, ShieldCheck,
} from 'lucide-react';
import './about.css';

// One line in a grouped list: a title, a short explanation, and an
// optional link out (opens in a new tab).
const Row = ({
  title, detail, href = null, meta = null,
}) => {
  const body = (
    <>
      <span className="about-row-text">
        <span className="about-row-title">{title}</span>
        <span className="about-row-detail">{detail}</span>
      </span>
      {meta && <span className="about-row-meta">{meta}</span>}
      {href && <ExternalLink aria-hidden="true" className="about-row-out" />}
    </>
  );
  return (
    <li>
      {href ? (
        <a className="about-row is-link" href={href} target="_blank" rel="noreferrer">
          {body}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : <div className="about-row">{body}</div>}
    </li>
  );
};

Row.propTypes = {
  title: PropTypes.string.isRequired,
  detail: PropTypes.string.isRequired,
  href: PropTypes.string,
  meta: PropTypes.string,
};

const Group = ({ icon: Icon, title, children }) => (
  <section className="about-group" aria-label={title}>
    <h2 className="eyebrow about-group-title">
      <Icon aria-hidden="true" />
      {title}
    </h2>
    <ul className="card about-list">{children}</ul>
  </section>
);

Group.propTypes = {
  icon: PropTypes.elementType.isRequired,
  title: PropTypes.string.isRequired,
  children: PropTypes.node.isRequired,
};

const About = () => (
  <section className="about-page">
    <h1 className="page-title">About</h1>

    <div className="card about-hero">
      <span className="brand-dot about-dot" aria-hidden="true" />
      <div>
        <p className="about-name">Weather Report</p>
        <p className="muted about-lede">
          Current conditions, the next 24 hours and a week ahead for the places
          you care about, read like a set of instruments.
        </p>
      </div>
    </div>

    <Group icon={Database} title="Data sources">
      <Row
        title="WeatherAPI.com"
        detail="Current conditions, hourly and 3-day forecasts, sunrise and sunset, and place search."
        href="https://www.weatherapi.com/"
        meta="Primary"
      />
      <Row
        title="Open-Meteo"
        detail="Days 4–7 of the forecast, shown slightly faded. Data under CC BY 4.0."
        href="https://open-meteo.com/"
        meta="Extended"
      />
    </Group>

    <Group icon={RefreshCw} title="How it works">
      <Row title="Refreshes every 5 minutes" detail="Saved locations and the open forecast update on their own while the tab is open." />
      <Row title="Comfort from the dew point" detail="Humidity labels (dry to miserable) follow the dew point, which tracks how muggy the air feels better than relative humidity." />
      <Row title="Instruments" detail="The thermometer magnifies today’s range; the rain gauge, pressure dial and compass read like the real tools." />
    </Group>

    <Group icon={ShieldCheck} title="Privacy">
      <Row title="Nothing leaves your browser" detail="Your saved locations, their order and recent searches are kept in this browser only. There’s no account and no tracking." />
    </Group>

    <Group icon={Layers} title="Built with">
      <Row title="React and Redux Toolkit" detail="Interface and app state." />
      <Row title="UI SDK" detail="Accessible components: menus, sheets, meters and scroll areas." href="https://www.npmjs.com/package/@ui-sdk/react" />
      <Row title="Lucide" detail="Icons." href="https://lucide.dev/" />
      <Row title="Geist Sans and Geist Mono" detail="Typefaces by Vercel." href="https://vercel.com/font" />
    </Group>

    <Group icon={CodeXml} title="Credits">
      <Row title="Made by Paul Kaizirege" detail={`© ${new Date().getFullYear()}`} />
      <Row title="Source code" detail="kaizipaul/weather-report on GitHub." href="https://github.com/kaizipaul/weather-report" />
    </Group>
  </section>
);

export default About;
