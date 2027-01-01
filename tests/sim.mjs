import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const {createEngine} = await import(pathToFileURL((process.argv[2] || "../Asterwyld-Engine/Realtime") + "/web/engine.mjs"));
const scenario = JSON.parse(readFileSync(new URL("../map/scenario.json",import.meta.url)));
const { createGame, step, input, HEROES, LANES } = createEngine(scenario);

const dt = 1/30;
const game = (...kinds) => createGame(kinds.map((kind,i) => ({id:String(i), name:"Игрок "+i, kind})));
const advance = (s,n) => { for (let i=0; i<n; i++) step(s,dt); };
const radius = o => Math.hypot(o.x-640,o.y-360);

assert.throws(() => game());
assert.throws(() => game("constructor"));
assert.throws(() => game(...Array(5).fill("mage")));
assert.equal(LANES.length,4);
{
  const s = game("ranger");
  const h = s.heroes[0];
  assert.equal(input(s,"bogus",{type:"next"}),false);
  for (const cmd of [null, {type:"buy",item:"__proto__"}, {type:"buy",item:"repair"},
    {type:"dir",x:2,y:0}, {type:"go",x:NaN,y:1}, {type:"go",x:1,y:"1"}, {type:"skill"}])
    assert.equal(input(s,h.id,cmd),false);
  assert.equal(h.gold,25);
  const initial = h.damage;
  assert.ok(input(s,h.id,{type:"buy",item:"power"}));
  assert.ok(h.damage > initial && h.gold === 0);
  assert.equal(input(s,h.id,{type:"buy",item:"speed"}),false);
  const before = {...h};
  input(s,h.id,{type:"dir",x:1,y:1});
  advance(s,15);
  assert.ok(Math.abs(Math.hypot(h.x-before.x,h.y-before.y)-HEROES.ranger.move/2)<1e-6);
  input(s,h.id,{type:"dir",x:0,y:0});
  step(s,dt);
  assert.equal(h.moving,false);
  input(s,h.id,{type:"go",x:500,y:225});
  advance(s,100);
  assert.deepEqual([h.x,h.y],[500,225]);
  advance(s,185);
  assert.equal(s.phase,"fight");
  assert.equal(input(s,h.id,{type:"buy",item:"speed"}),false);
  const copy = JSON.parse(JSON.stringify(s));
  advance(copy,60);
  advance(s,60);
  assert.deepEqual(copy,s);
}
{
  const s = game("mage");
  const h = s.heroes[0];
  s.core = 920;
  assert.ok(input(s,h.id,{type:"buy",item:"repair"}));
  assert.deepEqual([s.core,h.gold],[s.maxCore,10]);
  input(s,h.id,{type:"next"});
  step(s,dt);
  const e = s.enemies[0];
  Object.assign(e,{x:h.x,y:h.y+10,hp:500,maxHp:500,attack:0});
  h.hp = 1;
  assert.ok(input(s,h.id,{type:"skill"}));
  assert.ok(e.slow > 0);
  assert.equal(input(s,h.id,{type:"skill"}),false);
  step(s,dt);
  assert.equal(h.respawn,6);
  assert.equal(input(s,h.id,{type:"go",x:600,y:100}),false);
  advance(s,181);
  assert.ok(h.respawn === 0 && h.hp > 0);
}

// Play through real waves, using only actions available to players.
function play(kinds,active) {
  const s = game(...kinds);
  let boss = false, maxBytes = 0;
  const waves = new Set(), lanes = new Set();
  for (let i=0; i<30*300; i++) {
    if (active && s.phase !== "fight") {
      assert.equal(s.timer,s.wave === 1 ? 10 : 12);
      for (const h of s.heroes) {
        if (s.core<700) input(s,h.id,{type:"buy",item:"repair"});
        while (h.gold >= 25)
          assert.ok(input(s,h.id,{type:"buy",item:h.power>h.speed?"speed":"power"}));
      }
      assert.ok(input(s,"0",{type:"next"}));
    }
    if (active && i%10 === 0) for (const h of s.heroes) {
      input(s,h.id,{type:"skill"});
      const e = s.enemies.filter(e=>e.hp>0).sort((a,b)=>radius(a)-radius(b))[0];
      if (e) input(s,h.id,{type:"go",x:e.x,y:e.y});
    }
    step(s,dt);
    if (i%15 === 0) maxBytes = Math.max(maxBytes,Buffer.byteLength(JSON.stringify(s)));
    waves.add(s.wave);
    for (const e of s.enemies) {
      lanes.add(e.lane);
      if (e.kind === "boss") { assert.equal(s.wave,6); boss = true; }
    }
    if (s.phase === "won" || s.phase === "lost") break;
  }
  assert.equal(s.phase,active ? "won" : "lost");
  assert.equal(lanes.size,4);
  assert.ok(maxBytes<48000);
  if (active) {
    assert.ok(boss && s.core>0 && s.remaining===0 && !s.enemies.length);
    assert.equal(waves.size,6);
    assert.ok(s.heroes.every(h => h.level === 6));
  } else assert.equal(s.core,0);
  const frozen = JSON.stringify(s);
  assert.equal(input(s,"0",{type:"next"}),false);
  step(s,dt);
  assert.equal(JSON.stringify(s),frozen);
  console.log(kinds.join("+"),s.phase,"wave",s.wave,"core",s.core,"kills",s.kills,"peak bytes",maxBytes);
}

for (const kind of Object.keys(HEROES)) {
  play([kind],true);
  play([kind],false);
}
for (let n=2; n<=4; n++) play(["knight","mage","ranger","ranger"].slice(0,n),true);
