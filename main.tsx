import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <div className="fixed bottom-2 right-3 z-[60] px-2.5 py-1 rounded-full text-[11px] font-medium bg-slate-900/80 text-white backdrop-blur pointer-events-none select-none">
      Built by Shivam Kashyap
    </div>
  </>
);
