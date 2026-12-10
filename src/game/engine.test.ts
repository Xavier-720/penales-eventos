import { describe, expect, it } from 'vitest';
import {
  CLEAR_DIVES,
  RULES,
  applyOutcome,
  createRound,
  decideShot,
  getRoundStatus,
  isZone,
  keeperPose,
  shotTarget,
  type Outcome,
  type Random,
  type Zone,
} from './engine';

/** Devuelve una secuencia fija de números para controlar el azar. */
function sequence(...values: number[]): Random {
  let index = 0;
  return () => values[index++] ?? 0;
}

describe('createRound', () => {
  it('arranca vacía, con los cinco tiros disponibles', () => {
    const round = createRound();
    expect(round).toEqual({
      goals: 0,
      misses: 0,
      shot: 0,
      results: [null, null, null, null, null],
    });
  });
});

describe('decideShot', () => {
  /** Un arquero en (col,row) ataja la zona si coincide el palo y, a los costados, la altura. */
  const keeperSaves = (zone: number, col: number, row: number) =>
    col === zone % 3 && (col === 1 || row === Math.floor(zone / 3));

  it('es gol cuando el primer número cae bajo la probabilidad de gol', () => {
    const decision = decideShot(4, sequence(0, 0));
    expect(decision.outcome).toBe('goal');
    // En un tiro abajo al medio el arquero solo se tira abajo a un costado.
    expect(decision.keeper).toEqual({ col: 0, row: 1 });
  });

  it('en una atajada el arquero va al mismo palo y la misma altura', () => {
    const decision = decideShot(5, sequence(0.99));
    expect(decision.outcome).toBe('save');
    expect(decision.keeper).toEqual({ col: 2, row: 1 });
  });

  it('el arquero en el medio ataja arriba y abajo', () => {
    expect(decideShot(1, sequence(0.99, 0.9)).outcome).toBe('save');
    expect(decideShot(4, sequence(0.99, 0.1)).outcome).toBe('save');
    expect(decideShot(4, sequence(0.99, 0.9)).keeper.col).toBe(1);
  });

  it('en un gol el arquero se tira solo a estiradas limpias', () => {
    for (let zone = 0; zone <= 5; zone += 1) {
      for (const r of [0, 0.2, 0.4, 0.6, 0.8, 0.99]) {
        const decision = decideShot(zone as Zone, sequence(0, r));
        const guess = decision.keeper.row * 3 + decision.keeper.col;
        expect(decision.outcome).toBe('goal');
        expect(keeperSaves(zone, decision.keeper.col, decision.keeper.row)).toBe(false);
        expect(CLEAR_DIVES[zone as Zone]).toContain(guess);
      }
    }
  });

  it('las estiradas limpias nunca incluyen la zona del tiro', () => {
    for (let zone = 0; zone <= 5; zone += 1) {
      expect(CLEAR_DIVES[zone as Zone].length).toBeGreaterThan(0);
      expect(CLEAR_DIVES[zone as Zone]).not.toContain(zone);
    }
  });

  it('los tiros altos a los costados pueden irse afuera', () => {
    const decision = decideShot(0, sequence(0.99, 0.05, 0));
    expect(decision.outcome).toBe('wide');
    expect(keeperSaves(0, decision.keeper.col, decision.keeper.row)).toBe(false);
  });

  it('el tiro alto al medio nunca se va afuera', () => {
    expect(decideShot(1, sequence(0.99, 0, 0)).outcome).toBe('save');
  });

  it('los tiros bajos no se van afuera', () => {
    expect(decideShot(3, sequence(0.99, 0, 0)).outcome).toBe('save');
  });

  it('se gana cerca de 3 de cada 10 rondas, patee donde patee', () => {
    // RNG determinista (mulberry32) para que el test sea estable.
    let seed = 12345;
    const rng: Random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const rounds = 20_000;
    let wins = 0;
    for (let i = 0; i < rounds; i += 1) {
      let round = createRound();
      while (getRoundStatus(round) === 'playing') {
        const zone = Math.floor(rng() * 6) as 0;
        round = applyOutcome(round, decideShot(zone, rng).outcome);
      }
      if (getRoundStatus(round) === 'won') wins += 1;
    }

    expect(wins / rounds).toBeGreaterThan(0.28);
    expect(wins / rounds).toBeLessThan(0.32);
  });
});

describe('applyOutcome', () => {
  it('suma un gol y avanza el tiro', () => {
    const round = applyOutcome(createRound(), 'goal');
    expect(round.goals).toBe(1);
    expect(round.misses).toBe(0);
    expect(round.shot).toBe(1);
    expect(round.results[0]).toBe('goal');
  });

  it('cuenta atajadas y afuera como errados', () => {
    const first = applyOutcome(createRound(), 'save');
    const second = applyOutcome(first, 'wide');
    expect(second.goals).toBe(0);
    expect(second.misses).toBe(2);
    expect(second.shot).toBe(2);
    expect(second.results.slice(0, 2)).toEqual(['save', 'wide']);
  });

  it('es inmutable', () => {
    const original = createRound();
    applyOutcome(original, 'goal');
    expect(original.goals).toBe(0);
    expect(original.shot).toBe(0);
  });

  it('ignora jugadas después del quinto tiro', () => {
    let round = createRound();
    for (let i = 0; i < RULES.shots; i += 1) {
      round = applyOutcome(round, 'goal');
    }
    const after = applyOutcome(round, 'goal');
    expect(after).toBe(round);
  });
});

describe('getRoundStatus', () => {
  it('sigue jugando al empezar', () => {
    expect(getRoundStatus(createRound())).toBe('playing');
  });

  it('gana al llegar a tres goles, aunque queden tiros', () => {
    let round = createRound();
    for (let i = 0; i < 3; i += 1) {
      round = applyOutcome(round, 'goal');
    }
    expect(round.shot).toBe(3);
    expect(getRoundStatus(round)).toBe('won');
  });

  it('pierde cuando ya no alcanzan los tiros', () => {
    let round = createRound();
    for (let i = 0; i < 3; i += 1) {
      round = applyOutcome(round, 'save');
    }
    expect(getRoundStatus(round)).toBe('lost');
  });

  it('sigue con chances hasta el final', () => {
    let round = createRound();
    round = applyOutcome(round, 'goal');
    round = applyOutcome(round, 'goal');
    round = applyOutcome(round, 'save');
    round = applyOutcome(round, 'save');
    expect(getRoundStatus(round)).toBe('playing');

    round = applyOutcome(round, 'save');
    expect(getRoundStatus(round)).toBe('lost');
  });
});

describe('shotTarget', () => {
  it('apunta al centro de cada zona', () => {
    expect(shotTarget(0, 'goal')).toEqual({ x: 21, y: 24 });
    expect(shotTarget(4, 'goal')).toEqual({ x: 50, y: 55 });
    expect(shotTarget(5, 'goal')).toEqual({ x: 79, y: 55 });
  });

  it('desvía los tiros afuera', () => {
    expect(shotTarget(2, 'wide')).toEqual({ x: 99, y: 8 });
    expect(shotTarget(0, 'wide')).toEqual({ x: 1, y: 8 });
  });

  it('en una atajada la pelota llega al centro de la zona, donde está el guante', () => {
    expect(shotTarget(4, 'save')).toEqual({ x: 50, y: 55 });
    expect(shotTarget(0, 'save')).toEqual(shotTarget(0, 'goal'));
  });
});

describe('keeperPose', () => {
  const decision = (col: 0 | 1 | 2, row: 0 | 1, outcome: Outcome = 'goal') => ({
    outcome,
    keeper: { col, row },
  });

  it('salta en el lugar si va al medio arriba', () => {
    expect(keeperPose(decision(1, 0))).toEqual({
      left: 50,
      top: 66.5,
      rotation: 0,
      shadowLeft: 50,
      shadowWidth: 22,
    });
  });

  it('achica abajo si va al medio abajo', () => {
    expect(keeperPose(decision(1, 1))).toEqual({
      left: 50,
      top: 80.6,
      rotation: 0,
      shadowLeft: 50,
      shadowWidth: 22,
    });
  });

  it('vuela al ángulo izquierdo con el guante en la zona', () => {
    expect(keeperPose(decision(0, 0))).toEqual({
      left: 55.4,
      top: 67.3,
      rotation: -30,
      shadowLeft: 45,
      shadowWidth: 40,
    });
  });

  it('las estiradas a la derecha son el espejo de las de la izquierda', () => {
    for (const row of [0, 1] as const) {
      const left = keeperPose(decision(0, row));
      const right = keeperPose(decision(2, row));
      expect(right.left).toBeCloseTo(100 - left.left, 5);
      expect(right.top).toBe(left.top);
      expect(right.rotation).toBe(-left.rotation);
      expect(right.shadowLeft).toBeCloseTo(100 - left.shadowLeft, 5);
    }
  });

  it('el arquero nunca se sale del escenario', () => {
    for (const col of [0, 1, 2] as const) {
      for (const row of [0, 1] as const) {
        const pose = keeperPose(decision(col, row));
        expect(pose.left).toBeGreaterThan(0);
        expect(pose.left).toBeLessThan(100);
        expect(pose.top).toBeLessThan(100);
      }
    }
  });
});

describe('isZone', () => {
  it('acepta solo las seis zonas válidas', () => {
    expect([0, 1, 2, 3, 4, 5].every(isZone)).toBe(true);
    expect([-1, 6, 1.5, Number.NaN].some(isZone)).toBe(false);
  });
});
