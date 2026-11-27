import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import Settings from './Settings.jsx'
import Listings from './Listings.jsx'
import './index.css'

// /?settings is the staff page for the units; /?available is the public Available Properties page
// (/?available=<unit id> for one unit); everything else is the application
const params = new URLSearchParams(window.location.search)
const page = params.has('settings') ? <Settings /> : params.has('available') ? <Listings /> : <App />

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {page}
  </React.StrictMode>
)
