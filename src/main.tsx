import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

// Use contextBridge (preload이 준비된 경우에만 등록)
window.ipcRenderer?.on('main-process-message', (_event, message) => {
  console.log(message)
})
