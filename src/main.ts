import './ui/styles.css';
import { GameApp } from './ui/GameApp';

const stage = document.getElementById('game-stage');
if (stage) {
  new GameApp(stage);
}
