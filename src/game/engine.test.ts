import { describe, expect, it } from 'vitest';
import {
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
  it('ataja cuando el arquero elige el mismo palo y la misma altura', () => {
    const decision = decideShot(0, sequence(0, 0));
    expect(decision.outcome).toBe('save');
    expect(decision.keeper).toEqual({ col: 0, row: 0 });
  });

  it('el arquero en el medio cubre arriba y abajo', () => {
    expect(decideShot(1, sequence(0.4, 0.9)).outcome).toBe('save');
    expect(decideShot(4, sequence(0.4, 0.9)).outcome).toBe('save');
  });

  it('es gol si el arquero se va para el otro lado', () => {
    const decision = decideShot(4, sequence(0, 0));
    expect(decision.outcome).toBe('goal');
    expect(decision.keeper).toEqual({ col: 0, row: 0 });
  });

  it('no es gol si el arquero adivina el palo pero no la altura', () => {
    const decision = decideShot(3, sequence(0, 0));
    expect(decision.outcome).toBe('goal');
  });

  it('los tiros altos a los costados pueden irse afuera', () => {
    const decision = decideShot(0, sequence(0.99, 0, 0.05));
    expect(decision.outcome).toBe('wide');
  });

  it('el tiro alto al medio nunca se va afuera', () => {
    const decision = decideShot(1, sequence(0, 0, 0));
    expect(decision.outcome).toBe('goal');
  });

  it('los tiros bajos no se van afuera', () => {
    const decision = decideShot(3, sequence(0.99, 0, 0));
    expect(decision.outcome).toBe('goal');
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

  it('baja apenas la pelota en una atajada', () => {
    expect(shotTarget(4, 'save')).toEqual({ x: 50, y: 59 });
  });
});

describe('keeperPose', () => {
  const decision = (col: 0 | 1 | 2, row: 0 | 1, outcome: Outcome = 'goal') => ({
    outcome,
    keeper: { col, row },
  });

  it('se queda parado y salta si va al medio', () => {
    expect(keeperPose(decision(1, 0))).toEqual({
      left: 50,
      top: 68,
      rotation: 0,
      shadowLeft: 50,
      shadowWidth: 22,
    });
  });

  it('se queda abajo si adivina el medio y el tiro es bajo', () => {
    expect(keeperPose(decision(1, 1))).toEqual({
      left: 50,
      top: 74,
      rotation: 0,
      shadowLeft: 50,
      shadowWidth: 22,
    });
  });

  it('vuela al palo izquierdo', () => {
    expect(keeperPose(decision(0, 0))).toEqual({
      left: 28,
      top: 68,
      rotation: -55,
      shadowLeft: 24,
      shadowWidth: 40,
    });
  });

  it('vuela abajo al palo derecho', () => {
    expect(keeperPose(decision(2, 1))).toEqual({
      left: 72,
      top: 78,
      rotation: 82,
      shadowLeft: 76,
      shadowWidth: 40,
    });
  });
});

describe('isZone', () => {
  it('acepta solo las seis zonas válidas', () => {
    expect([0, 1, 2, 3, 4, 5].every(isZone)).toBe(true);
    expect([-1, 6, 1.5, Number.NaN].some(isZone)).toBe(false);
  });
});
