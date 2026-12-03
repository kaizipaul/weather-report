import React from 'react';
import { Route, Routes, useParams } from 'react-router-dom';
import NavBar from './Components/navbar/navBar';
import MyCities from './Components/mycities/myCities';
import Search from './Components/searchbar/searchBar';
import WeatherDetails from './Components/detailspage/detailsPage';
import Footer from './Components/footer/footer';

function DetailsRoute() {
  const { id } = useParams();
  return <WeatherDetails id={id} />;
}

function App() {
  return (
    <div className="app-shell">
      <NavBar />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<MyCities />} />
          <Route path="/details/:id" element={<DetailsRoute />} />
          <Route path="/search" element={<Search />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}

export default App;
