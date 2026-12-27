import { createRoot } from 'react-dom/client';
import '../../src/styles/design-tokens.css';
import '../../src/index.css';
import '../../src/demo-ui/demo-ui.css';
import CooperPage from '../../src/cooper/CooperPage';

createRoot(document.getElementById('root')!).render(<CooperPage />);
