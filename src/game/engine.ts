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
  wideChance: 0.12,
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
 * Orden de consumo del RNG (importante para los tests y para stubs):
 *   1. columna que elige el arquero,
 *   2. altura que elige el arquero,
 *   3. probabilidad de irse afuera (solo tiros altos a los costados).
 *
 * El arquero queda en el medio cubre ambas alturas; si se tira a un costado
 * solo cubre la altura que eligió.
 */
export function decideShot(zone: Zone, random: Random): ShotDecision {
  const col = zoneCol(zone);
  const row = zoneRow(zone);

  const keeperCol = randomInt(3, random) as 0 | 1 | 2;
  const keeperRow = randomInt(2, random) as 0 | 1;

  const saved = keeperCol === col && (keeperCol === 1 || keeperRow === row);
  const wide = !saved && row === 0 && col !== 1 && random() < RULES.wideChance;

  const outcome: Outcome = saved ? 'save' : wide ? 'wide' : 'goal';

  return { outcome, keeper: { col: keeperCol, row: keeperRow } };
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
  } else if (outcome === 'save') {
    y += 4;
  }

  return { x, y };
}

/** Posición y rotación del arquero para su estirada. */
export function keeperPose(decision: ShotDecision): KeeperPose {
  const { col, row } = decision.keeper;
  const direction = col - 1;

  if (direction === 0) {
    return {
      left: 50,
      top: row === 0 ? 68 : 74,
      rotation: 0,
      shadowLeft: 50,
      shadowWidth: 22,
    };
  }

  return {
    left: 50 + direction * 22,
    top: row === 0 ? 68 : 78,
    rotation: direction * (row === 0 ? 55 : 82),
    shadowLeft: 50 + direction * 26,
    shadowWidth: 40,
  };
}
