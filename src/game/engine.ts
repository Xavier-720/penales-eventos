/**
 * Motor del juego.
 *
 * Toda la lógica de una jugada vive acá, sin tocar el DOM, para poder
 * testearla de forma determinista. La UI se encarga de animar y mostrar.
 */

export const RULES = {
  shots: 5,
  goalsToWin: 3,
  autoRestartSeconds: 30,
  /**
   * Probabilidad de gol por tiro, igual para todas las zonas.
   * Con 5 tiros y 3 goles para ganar, 0.39 da ≈30% de rondas ganadas
   * (P(X ≥ 3) con X ~ Binomial(5, 0.39) ≈ 0.300), o sea ~3 de cada 10.
   */
  goalChance: 0.39,
  /** De los tiros errados altos a los costados, cuántos se van afuera. */
  wideChance: 0.3,
} as const;

export const ZONE_NAMES = [
  'arriba a la izquierda',
  'arriba al medio',
  'arriba a la derecha',
  'abajo a la izquierda',
  'abajo al medio',
  'abajo a la derecha',
] as const;

export type Zone = 0 | 1 | 2 | 3 | 4 | 5;
export type Outcome = 'goal' | 'save' | 'wide';
export type RoundStatus = 'playing' | 'won' | 'lost';
export type Random = () => number;

export interface Round {
  goals: number;
  misses: number;
  shot: number;
  results: Array<Outcome | null>;
}

export interface KeeperGuess {
  col: 0 | 1 | 2;
  row: 0 | 1;
}

export interface ShotDecision {
  outcome: Outcome;
  keeper: KeeperGuess;
}

export interface Target {
  x: number;
  y: number;
}

export interface KeeperPose {
  left: number;
  top: number;
  rotation: number;
  shadowLeft: number;
  shadowWidth: number;
}

/** Centros de las zonas, en porcentaje del escenario. */
export const STAGE = {
  goalLeft: 6,
  goalTop: 8,
  goalWidth: 88,
  goalHeight: 66,
  cols: [21, 50, 79] as const,
  rows: [24, 55] as const,
} as const;

/**
 * Medidas del arquero, tomadas del SVG de `index.html` y de `.keeper` en
 * `stage.css`. Si cambia el dibujo o el CSS, hay que actualizar esto.
 */
export const KEEPER = {
  /** Alto del arquero, en % del alto del escenario. */
  heightPct: 60,
  /** Alto del viewBox del SVG. */
  viewHeight: 110,
  /** `transform-origin: 50% 85%` expresado en coordenadas del SVG. */
  origin: { x: 35, y: 93.5 },
  /** Alto / ancho del escenario (`aspect-ratio: 4 / 3.5`). */
  stageRatio: 3.5 / 4,
} as const;

/** Punto del dibujo del arquero (coordenadas del SVG). */
interface LocalPoint {
  x: number;
  y: number;
}

/**
 * Cómo se estira el arquero hacia cada zona: rotación del cuerpo y qué parte
 * del dibujo tiene que quedar sobre la pelota.
 */
interface Dive {
  rotation: number;
  contact: LocalPoint;
  /** Corrimiento horizontal del punto de contacto respecto del centro de la zona. */
  aimX?: number;
}

const DIVES: Record<Zone, Dive> = {
  0: { rotation: -30, contact: { x: 4, y: 3 } }, // vuela y la saca con el guante izquierdo
  1: { rotation: 0, contact: { x: 35, y: 32 } }, // salta y la bloquea con el pecho
  2: { rotation: 30, contact: { x: 66, y: 3 } }, // guante derecho
  3: { rotation: -35, contact: { x: 17, y: 30 }, aimX: -3 }, // se tira abajo, rebota en el hombro
  4: { rotation: 0, contact: { x: 35, y: 63 } }, // achica abajo y la para con el cuerpo
  5: { rotation: 35, contact: { x: 53, y: 30 }, aimX: 3 }, // hombro derecho
};

/**
 * Para cada zona de tiro, hacia qué zonas se puede tirar el arquero en un gol
 * sin que el dibujo toque la pelota. Medido en el navegador, chequeando punto
 * por punto si la pelota se superpone con alguna parte del SVG.
 *
 * El arquero es grande respecto del arco, así que en los tiros al medio solo
 * quedan limpias las estiradas bajas a los costados.
 */
export const CLEAR_DIVES: Record<Zone, readonly Zone[]> = {
  0: [1, 2, 3, 4, 5],
  1: [3, 5],
  2: [0, 1, 3, 4, 5],
  3: [0, 1, 2, 4, 5],
  4: [3, 5],
  5: [0, 1, 2, 3, 4],
};

export function isZone(value: number): value is Zone {
  return Number.isInteger(value) && value >= 0 && value <= 5;
}

function zoneCol(zone: Zone): 0 | 1 | 2 {
  return (zone % 3) as 0 | 1 | 2;
}

function zoneRow(zone: Zone): 0 | 1 {
  return Math.floor(zone / 3) as 0 | 1;
}

function randomInt(max: number, random: Random): number {
  return Math.min(max - 1, Math.floor(random() * max));
}

export function createRound(): Round {
  return {
    goals: 0,
    misses: 0,
    shot: 0,
    results: Array.from({ length: RULES.shots }, () => null),
  };
}

/**
 * Resuelve una jugada.
 *
 * Primero se decide el resultado (con una probabilidad fija de gol, igual
 * para todas las zonas, así ninguna zona es "la fácil") y después se elige
 * una estirada del arquero coherente con ese resultado.
 *
 * Orden de consumo del RNG (importante para los tests y para stubs):
 *   1. si es gol (`random() < RULES.goalChance`),
 *   2. solo si NO es gol y el tiro es alto a un costado: si se va afuera,
 *   3. solo si NO es atajada: a cuál de las estiradas "limpias" se tira
 *      el arquero (ver `CLEAR_DIVES`).
 */
export function decideShot(zone: Zone, random: Random): ShotDecision {
  const col = zoneCol(zone);
  const row = zoneRow(zone);

  const isGoal = random() < RULES.goalChance;
  const canGoWide = row === 0 && col !== 1;
  const outcome: Outcome = isGoal
    ? 'goal'
    : canGoWide && random() < RULES.wideChance
      ? 'wide'
      : 'save';

  if (outcome === 'save') {
    // El arquero va exactamente a la zona del tiro: su pose pone el guante
    // (o el cuerpo) justo donde llega la pelota.
    return { outcome, keeper: { col, row } };
  }

  // Gol o afuera: el arquero se tira a una zona desde donde no toca la pelota.
  const options = CLEAR_DIVES[zone];
  const guess = options[randomInt(options.length, random)] as Zone;
  return { outcome, keeper: { col: zoneCol(guess), row: zoneRow(guess) } };
}

/** Aplica el resultado de una jugada y devuelve una ronda nueva (inmutable). */
export function applyOutcome(round: Round, outcome: Outcome): Round {
  if (round.shot >= RULES.shots) {
    return round;
  }

  const results = [...round.results];
  results[round.shot] = outcome;

  return {
    goals: round.goals + (outcome === 'goal' ? 1 : 0),
    misses: round.misses + (outcome === 'goal' ? 0 : 1),
    shot: round.shot + 1,
    results,
  };
}

/** Indica si la ronda sigue, se ganó o ya no hay chances matemáticas. */
export function getRoundStatus(round: Round): RoundStatus {
  if (round.goals >= RULES.goalsToWin) {
    return 'won';
  }

  const remaining = RULES.shots - round.shot;
  if (round.goals + remaining < RULES.goalsToWin) {
    return 'lost';
  }

  return 'playing';
}

/** Coordenadas de destino de la pelota, en porcentaje del escenario. */
export function shotTarget(zone: Zone, outcome: Outcome): Target {
  const col = zoneCol(zone);
  const row = zoneRow(zone);

  let x = STAGE.cols[col];
  let y = STAGE.rows[row];

  if (outcome === 'wide') {
    x += col === 0 ? -20 : 20;
    y -= 16;
  }

  return { x, y };
}

/**
 * Desplazamiento (en % del escenario) de un punto del dibujo respecto del
 * eje de giro del arquero, ya rotado.
 */
function rotatedOffset(point: LocalPoint, rotation: number): Target {
  const scale = KEEPER.heightPct / KEEPER.viewHeight;
  const dx = (point.x - KEEPER.origin.x) * scale;
  const dy = (point.y - KEEPER.origin.y) * scale;
  const rad = (rotation * Math.PI) / 180;
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
  // Las distancias horizontales se convierten a % del ancho del escenario.
  return { x: rx * KEEPER.stageRatio, y: ry };
}

/**
 * Posición y rotación del arquero para su estirada.
 *
 * El arquero se tira a la zona que eligió y su pose se calcula para que la
 * parte del cuerpo de `DIVES` quede justo sobre el centro de esa zona. Como en
 * una atajada elige la zona del tiro, la pelota termina en su guante o cuerpo.
 */
export function keeperPose(decision: ShotDecision): KeeperPose {
  const { col, row } = decision.keeper;
  const zone = (row * 3 + col) as Zone;
  const dive = DIVES[zone];

  const offset = rotatedOffset(dive.contact, dive.rotation);
  const pivotX = STAGE.cols[col] + (dive.aimX ?? 0) - offset.x;
  const pivotY = STAGE.rows[row] - offset.y;

  // El eje de giro está al 85% del alto: `top` es el borde inferior del dibujo.
  const left = pivotX;
  const top = pivotY + KEEPER.heightPct * 0.15;

  // La sombra va debajo del centro del cuerpo.
  const body = rotatedOffset({ x: 35, y: 50 }, dive.rotation);
  const diving = dive.rotation !== 0;

  const round1 = (value: number) => Math.round(value * 10) / 10;
  return {
    left: round1(left),
    top: round1(top),
    rotation: dive.rotation,
    shadowLeft: round1(pivotX + body.x),
    shadowWidth: diving ? 40 : 22,
  };
}
