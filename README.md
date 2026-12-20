# ECHOFALL: the boss that learns you

A 3D boss-duel game for the browser. Three guardians share one mind: they track how you
dodge, parry, attack and heal, and choose attacks that punish your habits.

## Play it on this computer
Double-click `index.html`. It runs in Chrome or Edge with no install.
(Opened this way, the boss uses its built-in lines. The language model is used once the game is deployed.)

## Put it live on Vercel
1. Create a GitHub repository and upload this whole folder (not `node_modules`).
2. On vercel.com choose **Add New > Project**, import the repository, keep every default, and press **Deploy**.
3. In the Vercel project go to **Settings > Environment Variables** and add
   `GEMINI_API_KEY` with a free key from https://aistudio.google.com/apikey, then **Redeploy**.
   Optional: `GEMINI_MODEL` to force a model, or `GROQ_API_KEY` as a backup provider.
4. Open the Vercel link on a phone and hold it in landscape.

## Files
- `index.html`: screens, HUD and touch controls
- `src/brain.js`: the boss AI (player habit model + attack selection). Start here for the viva.
- `src/game.js`: 3D scene, combat and game flow
- `api/ai.js`: serverless function that calls the language model (taunts, coach notes, strategy)
- `src/assets.js` and `assets/`: the 3D models, embedded into the bundle
- `bundle.js`: the built game that `index.html` loads

After editing anything in `src/`, rebuild with `npm install` then `npm run bundle`.

## Controls
- Keyboard: WASD move, J or left-click strike, Space dodge, K or right-click parry, L Echo Storm, F flask, P pause.
- Controller (Xbox layout): left stick move, X or RB strike, A or B dodge, LB or LT parry, RT Echo Storm, Y flask, Start pause. D-pad and A work on menus.
- Phone: joystick on the left, buttons on the right.

## Where the AI is
- `src/brain.js` PlayerProfile + BossBrain: measures your habits and picks the attack that punishes them.
- AI Director (`scoreMutations`, `chooseMutation`): mid-fight it rewrites one rule to counter you (seven possible rule changes).
- Between fights (`chooseCurse`, `playerTitle`, `localVerdict`): it names you, judges your play and curses your strongest habit.
- "Your Echo": a shadow copy that chains as many strikes as you do and rolls the way you roll.
- `api/ai.js`: a language model (Gemini, optional Groq) writes the taunts, coach notes and verdicts and may choose the rule change and curse, but only from the game's fixed lists. Everything falls back to local logic offline.

## Credits
The animated character rig and animations are the Universal Animation Library by Quaternius (quaternius.com), CC0.
Dungeon and graveyard models are from the KayKit packs by Kay Lousberg (www.kaylousberg.com), CC0.
Armour, helms, capes, weapons, effects, sound and all game code were made for this project.
