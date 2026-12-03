import React from 'react';
import { Separator } from '@ui-sdk/react/separator';
import './footer.css';

const Footer = () => (
  <footer className="site-footer">
    <div className="footer-inner">
      <p>
        {new Date().getFullYear()}
        {' '}
        © Paul Kaizirege
      </p>
      <Separator orientation="vertical" className="footer-sep" />
      <p>
        {'Data: '}
        <a href="https://www.weatherapi.com/" target="_blank" rel="noreferrer">WeatherAPI</a>
        {' & '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
      </p>
    </div>
  </footer>
);

export default Footer;
