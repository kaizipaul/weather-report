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
      <a href="https://www.weatherapi.com/" target="_blank" rel="noreferrer">Data source</a>
    </div>
  </footer>
);

export default Footer;
