import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const rootEl = document.getElementById('root')!;
// Clear the static boot loader from index.html before React takes over the container.
document.getElementById('boot-loader')?.remove();
createRoot(rootEl).render(<App />);
