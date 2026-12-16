import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import UIHost from './components/ui/UIHost.jsx'
import './styles/tokens.css'
import './styles/global.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
    <UIHost />
  </React.StrictMode>
)
