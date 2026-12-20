// Vercel serverless function: the boss's "voice and strategist".
// The browser sends what the boss has learned about the player; a language model
// answers with a taunt, a coaching note, and attack-weight multipliers.
// The API key lives in Vercel environment variables and never reaches the browser.

const ATTACKS = ['slash', 'sweepLeft', 'sweepRight', 'lunge', 'slam', 'feint', 'shockwave', 'blink', 'beam'];
// Rule changes the boss may impose mid-fight, and curses it may place between fights. The model can only pick from these.
const MUTATIONS = { closing: 'arena shrinks; counters keeping distance or retreating to heal', thorns: 'third strike in one opening is reflected; counters greed', sealed: 'nothing can be parried; counters parry reliance',
  leaden: 'rolls cost far more stamina; counters constant rolling', hesitate: 'every attack hesitates then snaps; counters early panic rolls', ashfall: 'fire rains where the player stands; counters passive waiting', eclipse: 'darkness, warnings show late; counters players who are not being hit' };
const CURSES = { heavyRoll: 'favourite roll direction costs double stamina', shortOpen: 'boss recovers 30% faster; counters greed', dryFlask: 'one flask fewer; counters heal reliance', dullParry: 'parry window halved; counters parry reliance', panicTax: 'early rolls give no protection; counters panic rolls' };

const SYSTEM = `You are the mind of a boss in ECHOFALL, a dark-fantasy duel game. The boss studies the player's habits and punishes them.
You receive JSON with the boss name, level, the event, and a profile of the player's habits measured by the game:
- dodgeLeft/dodgeRight/dodgeBack/dodgeForward: % of rolls in each direction
- panicRolls: % of rolls made too early in an attack wind-up
- parrySuccess (%), parryAttempts
- greed: average strikes the player takes per opening (above 1.7 is greedy)
- healsFar: % of heals done at long range; avgDistance: usual distance kept
Attack meanings: sweepLeft punishes rolling left, sweepRight punishes rolling right, lunge punishes rolling back or retreating to heal,
slam (unparryable) punishes greed, rolling forward and parry-reliance, feint punishes early panic rolls, shockwave punishes keeping distance, slash is the basic attack, blink teleports to where the player habitually rolls, beam is a rotating lance that punishes distance.

Reply with ONLY a JSON object:
{"line": string, "coach": string, "plan": {attackName: number}, "mutation": string, "curse": string, "title": string, "verdict": string}
- "line": the boss speaking to the player, in character, menacing, max 110 characters, and it must reference one REAL habit from the profile when rolls >= 3. No emojis.
- "coach": only when event is "death": 1-2 plain sentences (max 220 characters) of honest, specific advice to the player based on the profile and what killed them. Otherwise "".
- "mutation": only when event is "director": the key of ONE rule change from the "mutations" object given, the one that best counters this player's measured habits. "line" must then tell the player why. Otherwise "".
- "curse", "title", "verdict": only when event is "verdict" (between fights). "curse" is ONE key from the "curses" object that targets the player's strongest habit. "title" is a mocking epithet for the player of 2-4 words starting with "The" (max 32 characters). "verdict" is 2 sentences (max 200 characters) judging how they fought, quoting real numbers from the profile. Otherwise "".
- "plan": multipliers between 0.6 and 1.8 for the attacks you want the boss to use more (>1) or less (<1) next, chosen to exploit the profile. Only use the attack names given in "attacks".`;

function clean(s, max) { return typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max) : ''; }

function sanitize(obj, allowed, muts, curses) {
  const out = { line: clean(obj.line, 140), coach: clean(obj.coach, 280), plan: {} };
  if (typeof obj.mutation === 'string' && muts.includes(obj.mutation)) out.mutation = obj.mutation;
  if (typeof obj.curse === 'string' && curses.includes(obj.curse)) out.curse = obj.curse;
  const title = clean(obj.title, 36); if (title) out.title = title; const verdict = clean(obj.verdict, 240); if (verdict) out.verdict = verdict;
  if (obj.plan && typeof obj.plan === 'object') {
    for (const a of allowed) { const v = Number(obj.plan[a]); if (Number.isFinite(v)) out.plan[a] = Math.max(0.6, Math.min(1.8, v)); }
  }
  return out;
}

function parseJSON(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch (e) {}
  const m = text.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch (e) {} }
  return null;
}

async function callGemini(key, user) {
  const models = [process.env.GEMINI_MODEL, 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'].filter(Boolean);
  for (const model of models) {
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.9, maxOutputTokens: 2000 },
        }),
      });
      if (!r.ok) continue;
      const j = await r.json();
      const text = (((j.candidates || [])[0] || {}).content || {}).parts?.map((p) => p.text || '').join('') || '';
      const obj = parseJSON(text);
      if (obj) return { obj, model: 'Gemini (' + model + ')' };
    } catch (e) { /* try the next model */ }
  }
  return null;
}

async function callGroq(key, user) {
  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(7000),
      body: JSON.stringify({ model, temperature: 0.9, max_tokens: 400, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }] }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const obj = parseJSON(j.choices?.[0]?.message?.content);
    return obj ? { obj, model: 'Groq (' + model + ')' } : null;
  } catch (e) { return null; }
}

const hits = new Map();   // tiny per-instance rate limit: 30 calls a minute per IP
function limited(ip) {
  const now = Date.now(), rec = hits.get(ip) || { n: 0, t: now };
  if (now - rec.t > 60000) { rec.n = 0; rec.t = now; }
  rec.n++; hits.set(ip, rec); if (hits.size > 5000) hits.clear();
  return rec.n > 30;
}

module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const ip = String(req.headers['x-forwarded-for'] || 'x').split(',')[0];
  if (limited(ip)) return res.status(429).json({ error: 'slow down' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ error: 'bad request' });

  const kind = ['intro', 'death', 'half', 'director', 'verdict'].includes(b.kind) ? b.kind : 'intro';
  const muts = kind === 'director' && Array.isArray(b.mutations) ? b.mutations.filter((k) => Object.prototype.hasOwnProperty.call(MUTATIONS, k)) : [];
  const curses = kind === 'verdict' ? Object.keys(CURSES) : [];
  const allowed = Array.isArray(b.attacks) ? b.attacks.filter((a) => ATTACKS.includes(a)) : ATTACKS;
  const profile = {};
  if (b.profile && typeof b.profile === 'object') for (const k of Object.keys(b.profile).slice(0, 16)) { const v = Number(b.profile[k]); if (Number.isFinite(v)) profile[k.slice(0, 20)] = v; }
  const user = JSON.stringify({
    event: kind, boss: clean(b.boss, 40), level: Number(b.level) || 1, attacks: allowed, profile,
    attempts: Number(b.attempts) || 1, livesLeft: Number(b.lives) || 0,
    mutations: muts.length ? Object.fromEntries(muts.map((k) => [k, MUTATIONS[k]])) : undefined, curses: curses.length ? CURSES : undefined,
    killedBy: ATTACKS.includes(b.killedBy) ? b.killedBy : undefined, bossHpLeftPercent: Number(b.bossHpLeft) || undefined,
  });

  let out = null;
  if (process.env.GEMINI_API_KEY) out = await callGemini(process.env.GEMINI_API_KEY, user);
  if (!out && process.env.GROQ_API_KEY) out = await callGroq(process.env.GROQ_API_KEY, user);
  if (!out) return res.status(503).json({ error: 'no model available' });   // the game falls back to built-in lines
  return res.status(200).json({ ...sanitize(out.obj, allowed, muts, curses), model: out.model });
};
module.exports.SYSTEM = SYSTEM;
