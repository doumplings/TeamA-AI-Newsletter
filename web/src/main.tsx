// written by: Kim Seng Srun
// tested by: Derek Oum
// debugged by: Likheng Yeo
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
