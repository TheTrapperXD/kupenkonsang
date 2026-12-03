/**
 * ALL numeric balance values live in this file.
 * Tune here, then run `npm run balance` to see the effect on win rates.
 *
 * Conventions:
 *  - Probabilities are 0..1.
 *  - Damage / heal ranges are inclusive [min, max] integer rolls.
 *  - "chain" = the rest of the current phase (the scenario the skill was used in,
 *    plus any follow-up in the same phase such as an area blast or a chase).
 */
export const BALANCE = {
  /** Cycles (Day + Night) before the Final Showdown is forced. */
  maxCycles: 7,
  /** Hard stop: phases after the showdown starts before the Gamemakers end it. */
  showdownMaxPhases: 4,

  /** Every tribute has exactly these base stats. Only skills differ. */
  base: {
    hp: 85,
    attackDamage: [8, 14] as [number, number],
    hitChance: 0.6,
    critChance: 0.08,
    critMult: 1.5,
  },

  combat: {
    rounds: 3,
    ambushHitBonus: 0.15,
    nightHitMod: -0.05,
    minHit: 0.05,
    maxHit: 0.95,
    /** A side tries to flee when its average HP ratio drops below this. */
    fleeHpRatio: 0.45,
    fleeChance: 0.5,
    /** Pacing: flee chance × (1 − pressure × this). Late in the game there is nowhere left to run. */
    pressureFleeDrop: 1,
    /** Chance (per eligible attacker) to focus the weakest enemy instead of a random one; scaled by plan trait. */
    focusWeakest: 0.6,
    /** Winner takes the defeated tribute's item if it's better. */
    lootTheFallen: true,
  },

  movement: {
    stayBias: 0.35,
    /**
     * MBTI E/I routing flavour: E drifts toward lively open/urban landmarks, I toward covered zones.
     * Kept small so it changes where people walk, not how often they fight.
     */
    temperamentWeight: 0.08,
    /** Healthy tributes drift toward occupied zones (hunting). */
    huntWeight: 0.06,
    hideWhenHurtWeight: 0.15,
    lootTierWeight: 0.12,
    supplyDropWeight: 0.6,
    noise: 0.45,
    /** When this few remain, tributes are pulled toward the starting zone. */
    convergeAtAlive: 5,
    convergeWeight: 0.6,
    /** Late-game pull toward the centre, scaled by pressure (share of the roster already defeated). */
    pressureConverge: 1.5,
    /** Healthy tributes hunt harder as pressure rises: huntWeight × (1 + pressure × this). */
    pressureHunt: 4,
  },

  encounters: {
    allianceBase: 0.2,
    avoidBase: 0.18,
    ambushDay: 0.2,
    ambushNight: 0.36,
    maxAllianceSize: 3,
    /** All alliances dissolve when this many (or fewer) tributes are left. */
    dissolveAtAlive: 3,
    betrayBase: 0.03,
    betrayThinkerBonus: 0.02,
    betrayLateBonus: 0.1,
    /** Units that have a solo scenario even though someone else is in the zone. */
    soloWhenCrowded: 0.15,
    /**
     * Pacing: "pressure" = share of the roster already defeated (0 at the start, near 1 at the end).
     * Avoid chance × (1 − pressure × pressureAvoidDrop); solo-when-crowded × (1 − pressure × pressureSoloDrop).
     */
    pressureAvoidDrop: 1,
    /** Alliance chance × (1 − pressure × this): fewer new alliances late in the game. */
    pressureAllianceDrop: 1,
    pressureSoloDrop: 1,
  },

  loot: {
    findChance: 0.7,
    supplyDropChance: 0.3,
    /** Chance a solo tribute has a random event instead of looting. */
    soloEventChance: 0.35,
  },

  rest: {
    heal: [6, 12] as [number, number],
    /** Survival items are used when HP is below this ratio. */
    useSurvivalBelow: 0.65,
  },

  hazards: {
    /** Multiplier on each zone hazard's own chance. */
    chanceMult: 1.0,
    saveChance: 0.4,
    soloEventDamage: [5, 12] as [number, number],
  },

  zoneClosing: {
    startCycle: 2,
    /** From this cycle on, a zone also closes every Night. */
    nightlyFromCycle: 2,
  },

  skillUse: {
    /** Chance to fire an offensive skill during a Day fight (Night always fires: last chance this cycle). */
    dayChance: 0.6,
    /** Below this HP ratio a tribute always uses their skill if useful. */
    urgentHp: 0.5,
    /** J types may hold their skill on a "safe" day fight. */
    planHoldChance: 0.5,
  },

  /** Per terrain tag modifiers. Values add to probabilities or multiply damage. */
  terrain: {
    urban: { ambush: 0.0, hit: 0.0, vehicle: 0.1, area: 1.0, ranged: 0.0 },
    water: { ambush: -0.05, hit: -0.03, vehicle: -0.2, area: 1.0, ranged: 0.0 },
    forest: { ambush: 0.08, hit: -0.03, vehicle: -0.15, area: 1.0, ranged: -0.05 },
    dense: { ambush: 0.1, hit: -0.02, vehicle: -0.2, area: 1.1, ranged: -0.05 },
    open: { ambush: -0.1, hit: 0.03, vehicle: 0.1, area: 0.85, ranged: 0.05 },
    'high-ground': { ambush: 0.03, hit: 0.0, vehicle: -0.1, area: 1.0, ranged: 0.08 },
    indoor: { ambush: 0.05, hit: 0.0, vehicle: -0.3, area: 1.25, ranged: -0.05 },
    desert: { ambush: -0.08, hit: 0.0, vehicle: 0.05, area: 0.9, ranged: 0.03 },
    underground: { ambush: 0.1, hit: -0.03, vehicle: -0.3, area: 1.3, ranged: -0.1 },
  },

  /** Skill numbers. Structure (targets, duration, tags) lives in data/characters.ts. */
  skills: {
    liverpool: {
      hit: 0.85,
      damage: [22, 32] as [number, number],
      burn: [3, 7] as [number, number],
      /** After each kick: chance of a cramp that locks the skill for the whole next Day+Night cycle. Applies to Tahto too. */
      crampChance: 0.2,
    },
    nerd: {
      draws: 3,
      /** Expected-value heuristic: attack rounds a "for the chain" buff realistically gets (fights end early, ambushes, fleeing). */
      evEffectiveRounds: 1.8,
      /** Typical number of other tributes an area skill hits. */
      evAreaTargets: 1.6,
      /** Flat expected values for skills without a damage roll. */
      evInvisibility: 32,
      evCraft: 26,
      /**
       * Scenario scoring for Tahto's pick (see nerdOptions in skills.ts): score = expected value + situational bonuses.
       * He holds all 3 drawn skills and picks the best usable one at the moment he uses his skill.
       */
      pick: {
        /** area skills: per enemy in the zone beyond the first */
        areaPerExtraEnemy: 8,
        /** area skills: penalty per ally (or same-side tribute) who would be caught */
        areaAllyPenalty: 12,
        /** single-target damage that can finish the weakest visible enemy */
        finisherBonus: 15,
        /** escape-capable skill (Car, Enzo, Invisibility) when hurt and losing */
        escapeBonus: 25,
        /** Invisibility / Car when ambushed */
        ambushedBonus: 15,
        /** Flash Flood next to water */
        waterBonus: 8,
        /** Valorant Shot from high ground */
        highGroundBonus: 6,
        /** area skills or Flash Flood tracking when an enemy is invisible */
        trackingBonus: 12,
        /** Protein / Alcohol when healthy (HP ≥ buffHealthyAt) and facing an enemy */
        buffHealthyBonus: 5,
        buffHealthyAt: 0.6,
        /** Roblox crafting when missing a weapon or armor */
        craftMissingBonus: 15,
        /** expected cost of a cramp on Liverpool Shot (× crampChance) */
        crampCost: 20,
        /** Vecna Shot: cost of Tahto rolling his own natural 1 (× its 5% chance) */
        vecnaSelfDefeatCost: 60,
      },
    },
    king: { hit: 0.8, damage: [20, 30] as [number, number], instantDefeat: 0.15 },
    car: {
      escapeChance: 0.9,
      ramHit: 0.75,
      ramDamage: [30, 40] as [number, number],
      seats: 4,
    },
    enzo: {
      hit: 0.85,
      damage: [22, 30] as [number, number],
      chainHitBonus: 0.2,
      preventFleePenalty: 0.35,
      escapeChance: 0.85,
    },
    protein: { damageMult: 3.0, hitBonus: 0.15, incomingMult: 0.8 },
    valorant: { hit: 0.85, damage: [24, 32] as [number, number] },
    invisibility: { hitBonus: 0, critBonus: 0.05, fleeChance: 0.6, /** strikes from invisibility are careful jabs */ attackMult: 0.6 },
    whiskey: {
      damageMult: 2.05,
      /** "aggression up": extra swings per round while drunk */
      extraAttacks: 1,
      weaponMult: 2,
      hitMod: -0.03,
      incomingMult: 1.05,
      fleeMod: -0.15,
    },
    /** maxTargets: at most this many others in the zone are gassed per use (chosen at random from everyone eligible) */
    toxic: { damage: [9, 15] as [number, number], maxTargets: 3 },
    hardware: {
      weights: { arm: 1, taser: 1, bomb: 1 },
      armDamageMult: 1.8,
      armDefense: 4,
      taserHit: 0.85,
      taserDamage: [16, 24] as [number, number],
      taserStunRounds: 1,
      bombDamage: [22, 32] as [number, number],
      bombSelfHurtChance: 0.12,
      bombSelfDamageMult: 0.5,
    },
    roblox: { weaponWeight: 1, armorWeight: 1, survivalWeight: 1 },
    flood: {
      damage: [6, 10] as [number, number],
      waterMult: 1.4,
      enemyHitMod: -0.12,
      userHitBonus: 0.15,
      enemyFleeMod: -0.2,
    },
    guitar: { damage: [8, 14] as [number, number], stunChance: 0.2 },
    /**
     * Vecna Shot (Able): both sides roll a d20. Higher roll for the caster → (caster − opponent) × marginMult magic damage,
     * capped at damageCap. Natural 20 for the caster or natural 1 for the opponent → instant defeat of the opponent;
     * natural 1 for the caster → the caster is defeated. The die faces are fixed rules (see vecnaResolve in skills.ts).
     */
    vecna: { marginMult: 24, damageCap: 85 },
  },
} as const;

/**
 * The balance target: every tribute's win ratio (win rate ÷ fair share) must stay inside this band.
 * `npm run balance` flags tributes outside it (▲ / ▼), and src/engine/__tests__/balance.test.ts fails `npm test` (and CI).
 */
export const BALANCE_TARGET = {
  ratio: [0.85, 1.15] as [number, number],
  /** games the balance test simulates. Deterministic, so never flaky; enough that one ratio is good to about ±0.03. */
  testGames: 30000,
} as const;
