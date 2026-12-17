import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '../../../packages/ui/src/tokens.css';
import './base.css';
import './app.css';
import { App } from './App.tsx';
import { Gallery } from './Gallery.tsx';

// The component gallery stays reachable at #/gallery for design checks.
const gallery = window.location.hash === '#/gallery';

createRoot(document.getElementById('root')!).render(<StrictMode>{gallery ? <Gallery /> : <App />}</StrictMode>);
