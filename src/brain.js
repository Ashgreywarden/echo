// ECHOFALL boss brain: a habit model of the player plus a learning attack selector.
// Pure logic, no rendering, so it can be unit-tested in Node and explained in the viva.

export const ATTACKS = {
  //            dmg  windup  active  parry  range(min,ideal,max)
  slash:      { dmg: 18, windup: 0.70, active: 0.16, parry: true,  near: 0,  far: 5.0,  label: 'Cleave' },
  sweepLeft:  { dmg: 22, windup: 0.85, active: 0.50, parry: true,  near: 0,  far: 6.0,  label: 'Left Reaper' },
  sweepRight: { dmg: 22, windup: 0.85, active: 0.50, parry: true,  near: 0,  far: 6.0,  label: 'Right Reaper' },
  lunge:      { dmg: 24, windup: 0.80, active: 0.34, parry: true,  near: 3,  far: 13.0, label: 'Piercing Lunge' },
  slam:       { dmg: 30, windup: 1.00, active: 0.20, parry: false, near: 0,  far: 4.6,  label: 'Grave Slam' },
  feint:      { dmg: 22, windup: 1.30, active: 0.16, parry: true,  near: 0,  far: 5.0,  label: 'Hollow Feint' },
  shockwave:  { dmg: 16, windup: 0.95, active: 1.50, parry: false, near: 5,  far: 30.0, label: 'Ash Wave' },
  blink:      { dmg: 24, windup: 1.15, active: 0.16, parry: true,  near: 0,  far: 30.0, label: 'Echo Step' },
  beam:       { dmg: 22, windup: 1.25, active: 2.40, parry: false, near: 0,  far: 30.0, label: 'Memory Lance' },
};

export const LEVELS = [
  { id: 1, name: 'The Warden', title: 'Keeper of the First Gate', hp: 450, speed: 3.1, tempo: 1.18, dmg: 1.0, cooldown: 1.0,
    learn: 0, exploit: 1, attacks: ['slash', 'sweepLeft', 'sweepRight', 'slam', 'lunge'], color: 0x3f8cff, scale: 1.7 },
  { id: 2, name: 'The Mimic Knight', title: 'It Watches. It Learns.', hp: 650, speed: 3.7, tempo: 1.0, dmg: 1.15, cooldown: 0.75,
    learn: 1, exploit: 2, attacks: ['slash', 'sweepLeft', 'sweepRight', 'slam', 'lunge', 'feint', 'blink'], color: 0x9a6bff, scale: 1.9 },
  { id: 3, name: 'The Remembering One', title: 'It Already Knows You', hp: 850, speed: 4.3, tempo: 0.88, dmg: 1.3, cooldown: 0.5,
    learn: 1.6, exploit: 3, attacks: ['slash', 'sweepLeft', 'sweepRight', 'slam', 'lunge', 'feint', 'shockwave', 'blink', 'beam'], color: 0xff5533, scale: 2.15 },
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------
// PlayerProfile: what the boss remembers about how YOU fight.
// Frequencies are kept as decayed counts, so recent behaviour matters more.
// ---------------------------------------------------------------------------
export class PlayerProfile {
  constructor() {
    this.dodge = { left: 0, right: 0, back: 0, forward: 0 };
    this.dodgeEarly = 0;      // rolled in the first 45% of a wind-up (panic roll)
    this.dodgeTimed = 0;      // rolls made during any wind-up
    this.parryTry = 0;
    this.parryHit = 0;
    this.openings = 0;        // times the boss was open (recovering)
    this.strikesInOpenings = 0;
    this.heals = 0;
    this.healFar = 0;         // heals done at distance > 6
    this.distSum = 0;
    this.distN = 0;
    this.seen = {};           // attack -> times used against the player
    this.landed = {};         // attack -> times it hit
    this.fights = 0;
  }
  decay(f = 0.92) {
    for (const k in this.dodge) this.dodge[k] *= f;
    this.dodgeEarly *= f; this.dodgeTimed *= f;
    this.parryTry *= f; this.parryHit *= f;
    this.openings *= f; this.strikesInOpenings *= f;
    this.heals *= f; this.healFar *= f;
  }
  noteDodge(dir, windupFrac) {
    if (this.dodge[dir] === undefined) return;
    this.decay(0.94);
    this.dodge[dir] += 1;
    if (windupFrac !== null && windupFrac !== undefined) {
      this.dodgeTimed += 1;
      if (windupFrac < 0.45) this.dodgeEarly += 1;
    }
  }
  noteParry(success) { this.parryTry += 1; if (success) this.parryHit += 1; }
  noteOpening() { this.openings += 1; }
  noteStrikeInOpening() { this.strikesInOpenings += 1; }
  noteHeal(dist) { this.heals += 1; if (dist > 6) this.healFar += 1; }
  noteDistance(d) { this.distSum += d; this.distN += 1; if (this.distN > 600) { this.distSum *= 0.5; this.distN *= 0.5; } }
  noteOutcome(attack, hit) {
    this.seen[attack] = (this.seen[attack] || 0) + 1;
    if (hit) this.landed[attack] = (this.landed[attack] || 0) + 1;
  }
  get dodgeTotal() { const d = this.dodge; return d.left + d.right + d.back + d.forward; }
  // Probability the player's next roll goes in `dir` (Laplace-smoothed).
  pDodge(dir) { return (this.dodge[dir] + 0.5) / (this.dodgeTotal + 2); }
  get confidence() { return clamp(this.dodgeTotal / 5, 0, 1); }   // how sure the boss is
  get earlyRate() { return (this.dodgeEarly + 0.3) / (this.dodgeTimed + 1.5); }
  get parryRate() { return this.parryTry < 1 ? 0 : this.parryHit / this.parryTry; }
  get parryUse() { return clamp(this.parryTry / 6, 0, 1); }
  get greed() { return this.openings < 1 ? 1 : this.strikesInOpenings / this.openings; }
  get healFarRate() { return this.heals < 1 ? 0 : this.healFar / this.heals; }
  get avgDist() { return this.distN ? this.distSum / this.distN : 4; }
  hitRate(attack) { return ((this.landed[attack] || 0) + 1) / ((this.seen[attack] || 0) + 2); }

  favouriteDodge() {
    let best = 'back', bv = -1;
    for (const k in this.dodge) if (this.dodge[k] > bv) { bv = this.dodge[k]; best = k; }
    return { dir: best, p: this.pDodge(best) };
  }
  summary() {
    const pct = (v) => Math.round(v * 100);
    return {
      rolls: Math.round(this.dodgeTotal * 10) / 10,
      dodgeLeft: pct(this.pDodge('left')), dodgeRight: pct(this.pDodge('right')),
      dodgeBack: pct(this.pDodge('back')), dodgeForward: pct(this.pDodge('forward')),
      panicRolls: pct(this.earlyRate), parrySuccess: pct(this.parryRate), parryAttempts: Math.round(this.parryTry),
      greed: Math.round(this.greed * 10) / 10, healsFar: pct(this.healFarRate),
      avgDistance: Math.round(this.avgDist * 10) / 10,
    };
  }
}

// ---------------------------------------------------------------------------
// BossBrain: scores every attack by how likely it is to punish this player.
//   score = base * rangeFit * (1 + learn * habitBonus) * track record * plan * variety
// Level 1 ignores the profile and runs a fixed pattern.
// ---------------------------------------------------------------------------
const L1_PATTERN = ['slash', 'slash', 'sweepLeft', 'slam', 'slash', 'sweepRight', 'lunge'];
const BASE = { slash: 1.0, sweepLeft: 0.55, sweepRight: 0.55, lunge: 0.6, slam: 0.6, feint: 0.4, shockwave: 0.45, blink: 0.42, beam: 0.3 };

export class BossBrain {
  constructor(level, profile, rng = Math.random) {
    this.level = level;
    this.profile = profile;
    this.rng = rng;
    this.step = 0;
    this.last = null;
    this.plan = {};           // multipliers suggested by the language-model strategist
    this.insight = null;      // human-readable reason for the latest pick
    this.lastScores = {};
  }
  setPlan(plan) {
    this.plan = {};
    if (!plan || typeof plan !== 'object') return;
    for (const a of Object.keys(ATTACKS)) {
      const v = Number(plan[a]);
      if (Number.isFinite(v)) this.plan[a] = clamp(v, 0.6, 1.8);   // code keeps the LLM inside safe bounds
    }
  }
  habitBonus(a, ctx) {
    const p = this.profile, c = p.confidence;
    switch (a) {
      case 'sweepLeft':  return c * Math.max(0, p.pDodge('left') - 0.25) * 4;
      case 'sweepRight': return c * Math.max(0, p.pDodge('right') - 0.25) * 4;
      case 'lunge': {
        let b = c * Math.max(0, p.pDodge('back') - 0.25) * 4;
        if (ctx.playerHpFrac < 0.45 && ctx.dist > 5) b += 0.8 + p.healFarRate * 1.5;   // punish the retreat-and-heal
        if (ctx.playerHealing) b += 2.5;
        return b;
      }
      case 'slam': {
        let b = Math.max(0, p.greed - 1.1) * 0.9;                    // greedy attackers
        b += c * Math.max(0, p.pDodge('forward') - 0.25) * 3;        // rolls into the boss
        b += p.parryUse * p.parryRate * 1.6;                         // good parriers get unparryable attacks
        if (ctx.playerAttacking) b += 0.8;
        return b;
      }
      case 'feint': return clamp(p.dodgeTimed / 4, 0, 1) * Math.max(0, p.earlyRate - 0.3) * 4 + p.parryUse * 0.6;
      case 'shockwave': return Math.max(0, p.avgDist - 5.5) * 0.35 + (ctx.dist > 8 ? 1 : 0);
      case 'blink': return c * p.favouriteDodge().p * 1.4 + (ctx.dist > 7 ? 1.2 : 0) + (ctx.playerHealing ? 1.5 : 0);   // appear where the habitual roll lands
      case 'beam': return (ctx.bossHpFrac < 0.5 ? 0.9 : 0) + Math.max(0, p.avgDist - 5) * 0.3 + c * Math.max(p.pDodge('left'), p.pDodge('right')) * 0.8;
      case 'slash': return -p.parryUse * p.parryRate * 0.6;          // stop feeding a strong parrier
      default: return 0;
    }
  }
  rangeFit(a, dist) {
    const A = ATTACKS[a];
    if (dist < A.near) return 0.15;
    if (dist > A.far) return a === 'lunge' || a === 'shockwave' ? 0.6 : 0.05;
    if (a === 'beam' && this.last === 'beam') return 0;
    return 1;
  }
  choose(ctx) {
    const lv = this.level;
    this.insight = null;
    if (lv.learn === 0) {                       // Level 1: fixed, readable pattern
      let a = L1_PATTERN[this.step++ % L1_PATTERN.length];
      if (ctx.dist > ATTACKS[a].far) a = 'lunge';
      this.last = a;
      return a;
    }
    const scores = {}; let total = 0, bestHabit = 0, bestHabitAttack = null;
    for (const a of lv.attacks) {
      const habit = this.habitBonus(a, ctx);
      const record = 0.6 + 0.8 * this.profile.hitRate(a);            // what has actually worked
      let s = BASE[a] * this.rangeFit(a, ctx.dist) * Math.max(0.2, 1 + lv.learn * habit) * record * (this.plan[a] || 1);
      if (a === this.last) s *= 0.45;                                // stay unpredictable
      s = Math.pow(Math.max(s, 0.0001), lv.exploit >= 3 ? 1.6 : 1.25);
      scores[a] = s; total += s;
      if (habit > bestHabit) { bestHabit = habit; bestHabitAttack = a; }
    }
    let r = this.rng() * total, pick = lv.attacks[0];
    for (const a of lv.attacks) { r -= scores[a]; if (r <= 0) { pick = a; break; } }
    this.lastScores = scores;
    this.last = pick;
    this.step++;
    if (pick === bestHabitAttack && bestHabit > 0.45) this.insight = this.explain(pick, ctx);
    return pick;
  }
  explain(a, ctx) {
    const p = this.profile, pc = (v) => Math.round(v * 100) + '%';
    switch (a) {
      case 'sweepLeft': return `You roll LEFT ${pc(p.pDodge('left'))} of the time`;
      case 'sweepRight': return `You roll RIGHT ${pc(p.pDodge('right'))} of the time`;
      case 'lunge': return ctx.playerHpFrac < 0.45 && ctx.dist > 5 ? 'You back off to heal' : `You roll BACK ${pc(p.pDodge('back'))} of the time`;
      case 'slam': return p.greed > 1.6 ? `You get greedy: ${p.greed.toFixed(1)} strikes per opening` : (p.parryRate > 0.4 ? 'You rely on parries' : 'You crowd it');
      case 'feint': return `You roll too early ${pc(p.earlyRate)} of the time`;
      case 'shockwave': return 'You keep your distance';
      case 'blink': return `It steps to where you roll: ${p.favouriteDodge().dir.toUpperCase()}`;
      case 'beam': return 'The lance turns the way you roll';
      default: return null;
    }
  }
}

// ---------------------------------------------------------------------------
// AI Director: mid-fight rule changes ("mutations") and between-fight curses.
// Each one is scored against the player's measured habits; the best counter wins.
// A language model may pick instead, but only from these lists.
// ---------------------------------------------------------------------------
export const MUTATIONS = {
  closing:  { name: 'Closing Ring',  rule: 'The arena shrinks. There is nowhere to back off to.', why: 'you keep your distance' },
  thorns:   { name: 'Thorned Hide',  rule: 'Your third strike in one opening is thrown back at you.', why: 'you get greedy in openings' },
  sealed:   { name: 'Iron Will',     rule: 'Nothing can be parried. Every zone is orange.', why: 'you lean on parries' },
  leaden:   { name: 'Leaden Air',    rule: 'Every roll costs far more stamina.', why: 'you roll constantly' },
  hesitate: { name: 'Hollow Rhythm', rule: 'Every attack hesitates, then snaps. Early rolls die.', why: 'you roll too early' },
  ashfall:  { name: 'Ashfall',       rule: 'Fire rains wherever you stand still.', why: 'you wait for it to come to you' },
  eclipse:  { name: 'Eclipse',       rule: 'The light dies. Danger zones show only at the last moment.', why: 'you read every warning perfectly' },
};
export function scoreMutations(p, ctx = {}) {
  const c = p.confidence, rollsPerMin = ctx.rollsPerMin || 0;
  return {
    closing: Math.max(0, p.avgDist - 4.2) * 0.5 + p.healFarRate * 1.2 + c * p.pDodge('back') * 1.2,
    thorns: Math.max(0, p.greed - 1.2) * 1.3,
    sealed: p.parryUse * (0.4 + p.parryRate * 1.6),
    leaden: Math.max(0, rollsPerMin - 14) * 0.08 + c * 0.25,
    hesitate: Math.min(1, p.dodgeTimed / 4) * Math.max(0, p.earlyRate - 0.25) * 2.4,
    ashfall: 0.45 + (ctx.idleFrac || 0) * 1.2,
    eclipse: 0.3 + (ctx.noHitStreak || 0) * 0.12,
  };
}
export function chooseMutation(p, ctx = {}, exclude = [], rng = Math.random) {
  const sc = scoreMutations(p, ctx); let best = null, bv = -1;
  for (const k of Object.keys(MUTATIONS)) { if (exclude.includes(k)) continue; const v = sc[k] + rng() * 0.25; if (v > bv) { bv = v; best = k; } }
  return best;
}
export const CURSES = {
  heavyRoll: { name: 'Marked Step', text: (p) => `Rolling ${p.favouriteDodge().dir} costs double stamina.` },
  shortOpen: { name: 'No Second Helpings', text: () => 'The next guardian recovers 30% faster after every attack.' },
  dryFlask:  { name: 'Cracked Flask', text: () => 'You enter the next fight with one flask fewer.' },
  dullParry: { name: 'Numb Wrist', text: () => 'Your parry window is cut in half.' },
  panicTax:  { name: 'Flinch', text: () => 'Rolls made too early no longer make you untouchable.' },
};
export function chooseCurse(p, rng = Math.random) {
  const c = p.confidence, sc = {
    heavyRoll: c * p.favouriteDodge().p * 2.2, shortOpen: Math.max(0, p.greed - 1.1) * 1.4, dryFlask: 0.35 + p.healFarRate * 1.5 + Math.min(1, p.heals / 4) * 0.5,
    dullParry: p.parryUse * (0.5 + p.parryRate * 1.5), panicTax: Math.min(1, p.dodgeTimed / 4) * Math.max(0, p.earlyRate - 0.25) * 2.6,
  };
  let best = 'heavyRoll', bv = -1; for (const k in sc) { const v = sc[k] + rng() * 0.2; if (v > bv) { bv = v; best = k; } }
  return best;
}
// A mocking epithet built from the two strongest habits.
export function playerTitle(p) {
  const f = p.favouriteDodge();
  const adj = p.dodgeTotal >= 3 && f.p > 0.4 ? { left: 'Left-Leaning', right: 'Right-Leaning', back: 'Backpedalling', forward: 'Headlong' }[f.dir] : p.earlyRate > 0.5 ? 'Flinching' : 'Unread';
  const noun = p.greed > 1.9 ? 'Glutton' : p.parryUse > 0.5 && p.parryRate > 0.4 ? 'Duelist' : p.earlyRate > 0.5 && p.dodgeTimed >= 3 ? 'Flincher' : p.healFarRate > 0.5 && p.heals >= 2 ? 'Flask-Hugger' : p.avgDist > 6 ? 'Wanderer' : 'Challenger';
  return `The ${adj} ${noun}`;
}
export function localVerdict(p) {
  const s = p.summary(), f = p.favouriteDodge(), out = [];
  if (p.dodgeTotal >= 3) out.push(`You roll ${f.dir} ${Math.round(f.p * 100)}% of the time.`);
  out.push(p.greed > 1.7 ? `You take ${s.greed} strikes per opening, which is one too many.` : p.earlyRate > 0.5 && p.dodgeTimed >= 3 ? `You roll early ${s.panicRolls}% of the time.` : p.parryUse > 0.4 ? `Your parries land ${s.parrySuccess}% of the time.` : `You keep ${s.avgDistance} paces away on average.`);
  out.push('The next guardian has been told.');
  return out.join(' ');
}

// Local fallback "coach": used when the language model is unreachable.
export function localCoach(profile, killedBy) {
  const s = profile.summary(), fav = profile.favouriteDodge(), tips = [];
  if (fav.p > 0.45 && profile.dodgeTotal >= 3) tips.push(`You rolled ${fav.dir} ${Math.round(fav.p * 100)}% of the time, and it read that. Mix your directions.`);
  if (profile.earlyRate > 0.5 && profile.dodgeTimed >= 3) tips.push('You roll the moment it moves. Wait for the red zone to fill.');
  if (profile.greed > 1.7) tips.push('You swing too many times per opening. Take two hits, then get out.');
  if (profile.parryTry >= 3 && profile.parryRate < 0.3) tips.push('Your parries are late. Parry just as the zone fills.');
  if (killedBy && ATTACKS[killedBy]) tips.push(`${ATTACKS[killedBy].label} finished you. ${killedBy === 'slam' ? 'It cannot be parried, so roll away.' : killedBy === 'lunge' ? 'Roll sideways, never back.' : killedBy === 'shockwave' ? 'Roll through the wave.' : 'Watch which side the zone covers.'}`);
  if (!tips.length) tips.push('Stay patient: dodge first, strike in the recovery.');
  return { coach: tips.slice(0, 2).join(' '), stats: s };
}

export function localTaunt(level, profile, event) {
  const fav = profile.favouriteDodge();
  const known = profile.dodgeTotal >= 3;
  const lines = {
    intro: [
      level.id === 1 ? 'Another one. Show me how you move.' : level.id === 2 ? 'Fight. I will become what beats you.' : (known ? `Still rolling ${fav.dir}? I remember.` : 'I have watched every step you took to get here.'),
    ],
    death: [known ? `Always ${fav.dir}. You are easy to read.` : 'Predictable.', 'Again. Teach me more.'],
    half: ['Good. Now I know enough.', 'You have shown me everything.'],
    win: ['You... changed. I did not learn that.'],
  };
  const arr = lines[event] || lines.intro;
  return arr[Math.floor(Math.random() * arr.length)];
}
