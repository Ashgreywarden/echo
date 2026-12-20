import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { prune, dedup } from '@gltf-transform/functions'; import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const KEEP = ['Idle_Loop', 'Sword_Idle', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Walk_Loop', 'Roll', 'Sword_Attack', 'Hit_Chest', 'Hit_Head', 'Death01', 'Spell_Simple_Enter', 'Spell_Simple_Idle_Loop', 'Spell_Simple_Shoot', 'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Punch_Cross', 'Punch_Jab', 'Interact', 'Crouch_Idle_Loop', 'Idle_Torch_Loop'];
const doc = await io.read('/home/user/assets_dl/ual/glTF/AnimationLibrary_Godot_Standard.gltf');
for (const a of doc.getRoot().listAnimations()) if (!KEEP.includes(a.getName())) { for (const c of a.listChannels()) c.dispose(); for (const sm of a.listSamplers()) { const i = sm.getInput(), o = sm.getOutput(); sm.dispose(); if (i && i.listParents().length <= 1) i.dispose(); if (o && o.listParents().length <= 1) o.dispose(); } a.dispose(); }
await doc.transform(prune(), dedup());
const glb = await io.writeBinary(doc); fs.writeFileSync('assets/mannequin.glb', glb); console.log('mannequin', (glb.length / 1e6).toFixed(2) + 'MB');
