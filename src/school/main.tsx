import ReactDOM from 'react-dom/client';
import { School } from './School';
// Not an @import in school.css: that would copy the font paths across as they stand,
// and they are written from src/.
import '../fonts.css';
import './school.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<School />);
