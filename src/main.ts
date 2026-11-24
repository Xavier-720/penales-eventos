import './styles/index.css';

import logoPng from './assets/img/logo.png';
import logoWebp from './assets/img/logo.webp';
import { GameAudio } from './game/audio';
import {
  RULES,
  STAGE,
  ZONE_NAMES,
  applyOutcome,
  createRound,
  decideShot,
  getRoundStatus,
  isZone,
  keeperPose,
  shotTarget,
  type Outcome,
  type Round,
  type ShotDecision,
  type Zone,
} from './game/engine';
import { STORAGE_KEYS, storage } from './game/storage';

type Phase = 'intro' | 'aiming' | 'shooting' | 'ended';

const DEFAULT_MESSAGE = 'Apuntá a uno de los círculos del arco para patear.';
const FLASH_TEXT: Record<Outcome, string> = {
  goal: '¡GOOOL!',
  save: '¡ATAJÓ!',
  wide: '¡AFUERA!',
};
const CONFETTI_COLORS = ['#e9ab3c', '#7a3a9e', '#f7f1dc', '#3f7a80'] as const;
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function get<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`No se encontró el elemento ${selector}`);
  }
  return element;
}

const stage = get<HTMLElement>('#stage');
const stageBox = get<HTMLElement>('#stageBox');
const zones = get<HTMLDivElement>('#zones');
const zoneButtons = Array.from(
  document.querySelectorAll<HTMLButtonElement>('#zones button[data-z]'),
);
const ball = get<HTMLDivElement>('#ball');
const keeper = get<HTMLDivElement>('#keeper');
const keeperShadow = get<HTMLDivElement>('#keeperShadow');
const net = get<HTMLDivElement>('#net');
const flash = get<HTMLDivElement>('#flash');
const message = get<HTMLParagraphElement>('#msg');
const end = get<HTMLDivElement>('#end');
const intro = get<HTMLDivElement>('#intro');
const confetti = get<HTMLDivElement>('#confetti');
const playButton = get<HTMLButtonElement>('#playBtn');
const goalsElement = get<HTMLSpanElement>('#goals');
const missesElement = get<HTMLSpanElement>('#misses');
const shotsElement = get<HTMLDivElement>('#shots');
const recordElement = get<HTMLParagraphElement>('#record');
const soundButton = get<HTMLButtonElement>('#soundBtn');
const soundLabel = get<HTMLSpanElement>('#soundLabel');
const introSoundButton = get<HTMLButtonElement>('#introSoundBtn');
const fullscreenButton = get<HTMLButtonElement>('#fsBtn');
const fullscreenLabel = get<HTMLSpanElement>('#fsLabel');
const backgroundElements = [get<HTMLElement>('.topbar'), stageBox, get<HTMLElement>('.foot')];

const audio = new GameAudio(storage.getBoolean(STORAGE_KEYS.sound, true));
const timers = new Set<number>();

let round: Round = createRound();
let phase: Phase = 'intro';
let streak = 0;
let bestStreak = Math.max(0, storage.getNumber(STORAGE_KEYS.bestStreak, 0));
let countdownId: number | undefined;

const shotsLabel = document.createElement('span');
shotsLabel.className = 'lbl';
shotsLabel.textContent = 'Tiros';
shotsElement.append(shotsLabel);

const shotDots = Array.from({ length: RULES.shots }, () => {
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.setAttribute('aria-hidden', 'true');
  shotsElement.append(dot);
  return dot;
});

/* ---------- Utilidades ---------- */

function later(callback: () => void, milliseconds: number): void {
  const id = window.setTimeout(() => {
    timers.delete(id);
    callback();
  }, milliseconds);
  timers.add(id);
}

function clearTimers(): void {
  timers.forEach((id) => window.clearTimeout(id));
  timers.clear();
}

function clearCountdown(): void {
  if (countdownId !== undefined) {
    window.clearInterval(countdownId);
    countdownId = undefined;
  }
}

function setZonesLocked(locked: boolean): void {
  zones.classList.toggle('locked', locked);
  zoneButtons.forEach((button) => {
    if (locked) {
      button.setAttribute('aria-disabled', 'true');
    } else {
      button.removeAttribute('aria-disabled');
    }
  });
}

function focusFirstZone(): void {
  zoneButtons[0]?.focus({ preventScroll: true });
}

function render(): void {
  goalsElement.textContent = String(round.goals);
  missesElement.textContent = String(round.misses);

  shotDots.forEach((dot, index) => {
    const result = round.results[index] ?? null;
    dot.classList.toggle('gol', result === 'goal');
    dot.classList.toggle('no', result !== null && result !== 'goal');
    dot.classList.toggle('now', result === null && phase === 'aiming' && index === round.shot);
    dot.textContent = result === 'goal' ? '✓' : result ? '✕' : '';
  });
}

function updateRecord(): void {
  if (bestStreak > 1) {
    recordElement.hidden = false;
    recordElement.textContent = `Tu mejor racha: ${bestStreak} goles seguidos`;
  } else {
    recordElement.hidden = true;
    recordElement.textContent = '';
  }
}

function applySoundButton(): void {
  const enabled = audio.isEnabled;
  soundButton.setAttribute('aria-pressed', String(enabled));
  soundLabel.textContent = enabled ? 'Sonido' : 'Sin sonido';
  soundButton.title = enabled ? 'Desactivar sonido' : 'Activar sonido';

  introSoundButton.setAttribute('aria-pressed', String(enabled));
  introSoundButton.setAttribute('aria-label', enabled ? 'Silenciar sonido' : 'Activar sonido');
  introSoundButton.title = enabled ? 'Silenciar sonido' : 'Activar sonido';
}

function setBackgroundInert(inert: boolean): void {
  backgroundElements.forEach((element) => {
    element.toggleAttribute('inert', inert);
  });
}

function showFlash(outcome: Outcome): void {
  flash.textContent = FLASH_TEXT[outcome];
  flash.className = `flash show ${outcome === 'goal' ? 'gol' : 'no'}`;
}

function hideFlash(): void {
  flash.className = 'flash';
  flash.textContent = '';
}

function resetPositions(): void {
  ball.classList.remove('spin');
  ball.style.left = '50%';
  ball.style.top = '91%';
  ball.style.transform = 'translate(-50%, -50%) scale(1)';

  keeper.classList.add('ready');
  keeper.style.left = '50%';
  keeper.style.top = '74%';
  keeper.style.transform = '';

  keeperShadow.style.left = '50%';
  keeperShadow.style.width = '22%';

  net.style.removeProperty('--hx');
  net.style.removeProperty('--hy');
}

/* ---------- Sonido ---------- */

function toggleSound(): void {
  audio.setEnabled(!audio.isEnabled);
  storage.setBoolean(STORAGE_KEYS.sound, audio.isEnabled);
  applySoundButton();

  if (audio.isEnabled) {
    audio.play('kick');
  }
}

/* ---------- Flujo de la partida ---------- */

function startRound(showIntro: boolean): void {
  clearTimers();
  clearCountdown();

  round = createRound();
  phase = showIntro ? 'intro' : 'aiming';
  streak = 0;

  intro.hidden = !showIntro;
  end.hidden = true;
  end.replaceChildren();
  confetti.replaceChildren();
  hideFlash();
  resetPositions();

  setZonesLocked(showIntro);
  zones.toggleAttribute('inert', showIntro);
  setBackgroundInert(showIntro);

  message.textContent = DEFAULT_MESSAGE;
  render();
  updateRecord();

  if (!showIntro) {
    audio.unlock();
    focusFirstZone();
  }
}

function beginGame(): void {
  audio.unlock();
  intro.hidden = true;
  zones.removeAttribute('inert');
  setBackgroundInert(false);
  setZonesLocked(false);
  phase = 'aiming';
  render();
  focusFirstZone();
}

function animateKeeper(decision: ShotDecision): void {
  const pose = keeperPose(decision);

  keeper.classList.remove('ready');
  keeper.style.left = `${pose.left}%`;
  keeper.style.top = `${pose.top}%`;
  keeper.style.transform = `translate(-50%, -100%) rotate(${pose.rotation}deg)`;

  keeperShadow.style.left = `${pose.shadowLeft}%`;
  keeperShadow.style.width = `${pose.shadowWidth}%`;
}

function animateBall(zone: Zone, outcome: Outcome): void {
  const target = shotTarget(zone, outcome);

  ball.classList.add('spin');
  ball.style.left = `${target.x}%`;
  ball.style.top = `${target.y}%`;
  ball.style.transform = 'translate(-50%, -50%) scale(0.42)';
}

function shoot(zone: Zone): void {
  if (phase !== 'aiming') {
    return;
  }

  phase = 'shooting';
  setZonesLocked(true);
  render();
  audio.play('kick');

  const decision = decideShot(zone, Math.random);
  animateKeeper(decision);
  animateBall(zone, decision.outcome);

  later(() => resolveShot(zone, decision), 560);
}

function resolveShot(zone: Zone, decision: ShotDecision): void {
  const { outcome } = decision;
  round = applyOutcome(round, outcome);

  if (outcome === 'goal') {
    streak += 1;
    if (streak > bestStreak) {
      bestStreak = streak;
      storage.setNumber(STORAGE_KEYS.bestStreak, bestStreak);
    }

    message.innerHTML = `¡Adentro! La pusiste <b>${ZONE_NAMES[zone]}</b>.`;

    const target = shotTarget(zone, 'goal');
    const hitX = ((target.x - STAGE.goalLeft) / STAGE.goalWidth) * 100;
    const hitY = ((target.y - STAGE.goalTop) / STAGE.goalHeight) * 100;
    net.style.setProperty('--hx', `${hitX}%`);
    net.style.setProperty('--hy', `${hitY}%`);
    net.classList.remove('hit');
    void net.offsetWidth;
    net.classList.add('hit');

    stage.classList.remove('shake');
    void stage.offsetWidth;
    stage.classList.add('shake');

    audio.play('goal');
  } else if (outcome === 'save') {
    streak = 0;
    message.innerHTML = `Pateaste <b>${ZONE_NAMES[zone]}</b> y el arquero adivinó.`;

    const target = shotTarget(zone, 'save');
    const columnShift = zone % 3 === 0 ? -12 : 12;
    ball.style.left = `${target.x + columnShift}%`;
    ball.style.top = '86%';
    ball.style.transform = 'translate(-50%, -50%) scale(0.7)';

    audio.play('save');
  } else {
    streak = 0;
    message.innerHTML = 'Muy al ángulo: <b>se fue desviado</b>.';
    audio.play('wide');
  }

  showFlash(outcome);
  render();
  updateRecord();

  const status = getRoundStatus(round);
  later(() => afterShot(status), 1350);
}

function afterShot(status: 'playing' | 'won' | 'lost'): void {
  hideFlash();

  if (status === 'won') {
    finish(true);
    return;
  }
  if (status === 'lost') {
    finish(false);
    return;
  }

  resetPositions();
  setZonesLocked(false);
  phase = 'aiming';

  const remaining = RULES.shots - round.shot;
  message.innerHTML += ` Te ${remaining === 1 ? 'queda' : 'quedan'} <b>${remaining}</b>.`;
  render();
}

function recordLine(): string {
  if (streak >= 2) {
    return `<p class="record-line">Racha de ${streak} goles seguidos</p>`;
  }
  if (bestStreak >= 2) {
    return `<p class="record-line">Tu mejor racha: ${bestStreak} goles seguidos</p>`;
  }
  return '';
}

function winTemplate(): string {
  return `
    <svg class="prize" viewBox="0 0 100 150" aria-hidden="true" focusable="false">
      <circle cx="50" cy="18" r="14" fill="none" stroke="#c3cbbf" stroke-width="5"/>
      <circle cx="50" cy="18" r="14" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="20 70"/>
      <path d="M50 32 V46" stroke="#c3cbbf" stroke-width="4"/>
      <circle cx="50" cy="49" r="5" fill="none" stroke="#c3cbbf" stroke-width="3"/>
      <circle cx="50" cy="96" r="42" fill="#f4f7f2" stroke="#5b2a78" stroke-width="6"/>
      <polygon points="50,78 67,90 61,110 39,110 33,90" fill="#0a1220"/>
      <path d="M50 78 V56 M67 90 L88 83 M61 110 L74 130 M39 110 L26 130 M33 90 L12 83" stroke="#0a1220" stroke-width="4"/>
    </svg>
    <h2 class="win" id="endTitle">¡Ganaste el llavero!</h2>
    <p class="end-sub">Gentileza de <b>Las Camisetas de Luifa</b></p>
    <p>Metiste <b>${round.goals} de ${round.shot}</b> penales. Mostrá esta pantalla en el local para retirar tu premio.</p>
    ${recordLine()}
    <div class="end-actions">
      <button class="btn" id="againBtn" type="button">Jugar de nuevo</button>
      <button class="btn btn--ghost" id="shareBtn" type="button">Compartir</button>
    </div>
    <p class="timer" id="timer"></p>
  `;
}

function loseTemplate(): string {
  const goalsText = `${round.goals} gol${round.goals === 1 ? '' : 'es'}`;
  return `
    <picture class="logo-sm">
      <source srcset="${logoWebp}" type="image/webp">
      <img src="${logoPng}" width="520" height="476" alt="Las Camisetas de Luifa">
    </picture>
    <h2 id="endTitle">Esta vez no</h2>
    <p>Metiste <b>${goalsText}</b> y necesitabas ${RULES.goalsToWin}. El arquero tuvo su noche.</p>
    ${recordLine()}
    <div class="end-actions">
      <button class="btn" id="againBtn" type="button">Revancha</button>
    </div>
    <p class="timer" id="timer"></p>
  `;
}

function startCountdown(seconds: number, onDone: () => void): void {
  const timer = end.querySelector<HTMLElement>('#timer');
  if (!timer) {
    return;
  }

  let remaining = seconds;
  const tick = (): void => {
    if (remaining <= 0) {
      timer.textContent = 'Volviendo al inicio…';
      clearCountdown();
      later(onDone, 800);
      return;
    }
    timer.textContent = `Volvés al inicio en ${remaining} s`;
    remaining -= 1;
  };

  tick();
  countdownId = window.setInterval(tick, 1000);
}

function finish(win: boolean): void {
  phase = 'ended';
  clearTimers();
  clearCountdown();
  setZonesLocked(true);
  zones.setAttribute('inert', '');
  setBackgroundInert(true);

  end.innerHTML = win ? winTemplate() : loseTemplate();
  end.hidden = false;

  audio.play(win ? 'win' : 'lose');
  message.textContent = win ? '¡Campeón!' : 'Probá otra vez.';
  if (win) {
    rain();
  }

  const againButton = end.querySelector<HTMLButtonElement>('#againBtn');
  const shareButton = end.querySelector<HTMLButtonElement>('#shareBtn');

  againButton?.addEventListener('click', () => startRound(false));
  shareButton?.addEventListener('click', () => {
    void shareResult(shareButton);
  });

  window.requestAnimationFrame(() => againButton?.focus({ preventScroll: true }));
  startCountdown(RULES.autoRestartSeconds, () => startRound(true));
}

/* ---------- Confeti y compartir ---------- */

function rain(): void {
  if (prefersReducedMotion.matches) {
    return;
  }

  const fragment = document.createDocumentFragment();

  for (let index = 0; index < 70; index += 1) {
    const piece = document.createElement('i');
    const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length] ?? CONFETTI_COLORS[0];
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = color;
    piece.style.animationDuration = `${1.8 + Math.random() * 1.8}s`;
    piece.style.animationDelay = `${Math.random() * 0.6}s`;
    fragment.append(piece);
  }

  confetti.replaceChildren(fragment);
  later(() => confetti.replaceChildren(), 5000);
}

function fallbackCopy(value: string): boolean {
  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();

  let copied: boolean;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }

  area.remove();
  return copied;
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return fallbackCopy(value);
  }
}

function shareFeedback(button: HTMLButtonElement, text: string): void {
  const original = button.textContent ?? 'Compartir';
  button.textContent = text;
  later(() => {
    button.textContent = original;
  }, 1800);
}

async function shareResult(button: HTMLButtonElement): Promise<void> {
  const text = `Metí ${round.goals} de ${round.shot} penales en “Penales por el Llavero”. ¿Me superás?`;
  const url = window.location.href.split('#')[0] ?? window.location.href;

  if (navigator.share) {
    try {
      await navigator.share({ title: 'Penales por el Llavero', text, url });
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
    }
  }

  const copied = await copyText(`${text} ${url}`);
  shareFeedback(button, copied ? '¡Copiado!' : 'No se pudo copiar');
}

/* ---------- Pantalla completa ---------- */

function setupFullscreen(): void {
  if (!document.fullscreenEnabled) {
    return;
  }

  fullscreenButton.hidden = false;
  fullscreenButton.addEventListener('click', () => {
    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : stageBox.requestFullscreen();

    void action.catch(() => {
      fullscreenButton.hidden = true;
    });
  });

  document.addEventListener('fullscreenchange', () => {
    const active = Boolean(document.fullscreenElement);
    fullscreenLabel.textContent = active ? 'Salir de pantalla completa' : 'Pantalla completa';
    fullscreenButton.title = fullscreenLabel.textContent;
  });
}

/* ---------- Eventos e inicio ---------- */

playButton.addEventListener('click', beginGame);
soundButton.addEventListener('click', toggleSound);
introSoundButton.addEventListener('click', toggleSound);

zones.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button[data-z]');
  if (!button || phase !== 'aiming') {
    return;
  }

  const zone = Number(button.dataset.z);
  if (isZone(zone)) {
    shoot(zone);
  }
});

applySoundButton();
setupFullscreen();
startRound(true);
window.requestAnimationFrame(() => playButton.focus({ preventScroll: true }));
document.documentElement.dataset.ready = 'true';
