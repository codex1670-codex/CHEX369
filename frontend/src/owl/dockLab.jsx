// Dev-only harness: mounts the real <OwlCompanion/> with stand-ins for the app's navigation. (npm run dev → /owl-dock-lab.html?owlperf=1)
import { createRoot } from 'react-dom/client';
import OwlCompanion from './OwlCompanion.jsx';
import { owlNotify } from './owlBus.js';

createRoot(document.getElementById('root')).render(<OwlCompanion route="feed" navigate={(k) => { document.getElementById('log').textContent = `navigate(${k})`; }} />);
document.getElementById('n1').onclick = () => owlNotify({ text: 'Message from priya and arun', kind: 'message' });
document.getElementById('open').onclick = () => window.dispatchEvent(new Event('chex:ai-open'));
