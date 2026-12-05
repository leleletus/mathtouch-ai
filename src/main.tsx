import '@fontsource-variable/nunito';
import './styles/app.css';
import { render } from 'preact';
import { App } from './ui/App';

render(<App />, document.getElementById('app')!);
