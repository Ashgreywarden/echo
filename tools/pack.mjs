// Packs the CC0 KayKit models used by the game: keeps only the animations we play, prunes the rest.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup } from '@gltf-transform/functions';
import fs from 'fs';
const D = '/home/user/assets_dl';
const ADV = `${D}/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures`;
const SKE = `${D}/KayKit-Character-Pack-Skeletons-1.0/addons/kaykit_character_pack_skeletons`;
const DUN = `${D}/KayKit-Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf`;
const HAL = `${D}/KayKit-Halloween-Bits-1.0/addons`;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const PLAYER = ['Idle', 'Running_A', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Walking_Backwards', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal',
  'Dodge_Forward', 'Dodge_Backward', 'Dodge_Left', 'Dodge_Right', 'Block', 'Block_Attack', 'Use_Item', 'Hit_A', 'Death_A', 'Cheer'];
const BOSS = ['Idle_Combat', '2H_Melee_Idle', 'Walking_A', 'Running_A', '2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', '2H_Melee_Attack_Spin', '2H_Melee_Attack_Stab', '1H_Melee_Attack_Jump_Chop',
  'Spellcast_Raise', 'Spellcast_Shoot', 'Hit_A', 'Hit_B', 'Death_C_Skeletons', 'Taunt', 'Spawn_Ground_Skeletons', 'Block_Hit'];
async function pack(src, out, keep) {
  const doc = await io.read(src);
  if (keep) for (const a of doc.getRoot().listAnimations()) if (!keep.includes(a.getName())) { for (const c of a.listChannels()) c.dispose(); for (const sm of a.listSamplers()) { const i = sm.getInput(), o = sm.getOutput(); sm.dispose(); if (i && i.listParents().length <= 1) i.dispose(); if (o && o.listParents().length <= 1) o.dispose(); } a.dispose(); }
  await doc.transform(prune(), dedup());
  const glb = await io.writeBinary(doc); fs.writeFileSync(`assets/${out}.glb`, glb);
  console.log(out, (glb.length / 1e6).toFixed(2) + 'MB');
}
const find = (root, name) => { const r = []; (function w(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = d + '/' + f.name; if (f.isDirectory()) w(p); else if (f.name === name) r.push(p); } })(root); return r[0]; };
await pack(`${ADV}/Characters/gltf/Knight.glb`, 'knight', PLAYER);
await pack(`${SKE}/Characters/gltf/Skeleton_Warrior.glb`, 'boss_warrior', BOSS);
await pack(`${SKE}/Characters/gltf/Skeleton_Rogue.glb`, 'boss_rogue', BOSS);
await pack(`${SKE}/Characters/gltf/Skeleton_Mage.glb`, 'boss_mage', BOSS);
for (const [f, o] of [['Skeleton_Blade.gltf', 'w_blade'], ['Skeleton_Axe.gltf', 'w_axe'], ['Skeleton_Staff.gltf', 'w_staff']]) await pack(`${SKE}/Assets/gltf/${f}`, o);
await pack(`${ADV}/Assets/gltf/sword_2handed.gltf`, 'w_sword2h');
const DUNGEON = ['pillar', 'pillar_decorated', 'column', 'wall', 'wall_broken', 'wall_arched', 'wall_archedwindow_gated', 'wall_cracked', 'wall_half', 'wall_pillar', 'torch_mounted', 'torch_lit', 'banner_patternA_red', 'banner_shield_red', 'banner_thin_red', 'rubble_large', 'rubble_half', 'floor_tile_large', 'floor_tile_large_rocks', 'sword_shield_broken', 'barrier_column'];
for (const n of DUNGEON) await pack(`${DUN}/${n}.gltf.glb`, 'd_' + n);
for (const n of ['tree_dead_large', 'tree_dead_medium', 'gravestone', 'grave_A', 'gravemarker_A', 'crypt', 'skull', 'ribcage', 'lantern_standing', 'post_skull', 'coffin', 'arch', 'fence_broken', 'shrine_candles', 'bone_A']) await pack(find(HAL, n + '.gltf'), 'h_' + n);
