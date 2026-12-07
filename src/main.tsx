import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { initUrlSync } from './state/store';
import './styles/index.css';

initUrlSync();
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
