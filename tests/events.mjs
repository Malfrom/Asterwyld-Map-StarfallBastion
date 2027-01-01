// Isolate long-running optional encounters using shortened clocks and weakened targets.
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {pathToFileURL} from 'node:url'
const web=pathToFileURL((process.argv[2]||'../Asterwyld-Battle/Realtime')+'/web/')
const {createCampaign}=await import(new URL('campaign.mjs',web))
const {pack,unpack}=await import(new URL('siege-wire.mjs',web))
const [map,r,g]=['campaign','roster','goods'].map(v=>JSON.parse(read(new URL('../map/'+v+'.json',import.meta.url))))
function setup(n=1,scheduled=null,mode='normal'){
 const m=structuredClone(map)
 if(scheduled)m.director.start=[scheduled]
 const players=r.selectable.slice(0,n).map((kind,i)=>({kind,name:kind,id:String(i)}))
 const c=createCampaign(m,r,g,players,mode),s=c.state,h=s.heroes[0]
 const send=(type,slot,player=h)=>c.command(player.id,{type,slot})
 const advance=seconds=>{for(let i=0;i<Math.round(seconds*20);i++)c.step(.05)}
 const frame=()=>assert(unpack(JSON.parse(JSON.stringify(pack(s))),players,m,r,g),'frame at '+s.time)
 const door=u=>{[u.x,u.y]=m.regions[m.arenaEntry]}
 const kill=e=>{e.hp=1;e.regen=0;h.x=e.x;h.y=e.y;h.attack=0;h.focus=e.id;c.step(.05);assert.equal(e.hp,0)}
 return {s,h,c,advance,send,frame,door,kill}
}
for(const mode of Object.keys(map.director.modes)){
 const {s,c,advance,frame}=setup(8,null,mode)
 assert.equal(s.lanes,8);advance(31);assert(s.wave>0);frame()
 assert.equal(c.command('0',{type:'portal',id:{toString:null}}),false)
 assert.equal(c.command('7',{type:'extra'}),false)
}
{
 const {send,s,h,frame}=setup()
 assert(send('reserve',3));assert(send('switch'));assert.notEqual(s.heroes[0].kind,h.kind);frame()
 assert(send('switch'));assert.equal(s.heroes[0],h);frame()
}
for(const [slot,a] of map.arenas.entries()){
 const {s,h,advance,send,frame,door,kill}=setup(3)
 for(const u of s.heroes)door(u)
 const before=h.goodsState.permanent.str
 assert(send('arena',slot));assert.equal(h.room,a.region)
 assert.equal(send('arena',slot,s.heroes[1]),!a.copies)
 assert(!send('arena',slot,s.heroes[2]));frame()
 const enemies=s.enemies.filter(e=>e.arena===slot)
 assert.equal(enemies.length,a.copies||1)
 advance(map.intro+.1)
 for(const e of enemies)if(e.hp>0)kill(e)
 if(a.item)assert(s.drops.some(d=>d.item===a.item))
 if(a.bonus)assert.equal(h.goodsState.permanent.str,before+a.bonus)
 assert(send('leaveArena'));door(h);assert(!send('arena',slot));frame()
}
for(const [idx,q] of map.duels.entries()){
 const {h,s,c,advance,kill,frame}=setup()
 h[q.field]=q.count-1
 const enemy=s.enemies[0]
 enemy.owner=10
 kill(enemy)
 assert.equal(s.event?.kind,'duel');frame()
 advance(12.1)
 for(const e of s.enemies.filter(e=>e.duel))if(e.hp>0)kill(e)
 assert(s.completed.includes(4+idx));frame()
 const drop=s.drops.find(d=>d.item===q.loot)
 assert(drop);h.x=drop.x;h.y=drop.y
 assert(c.command(h.id,{type:'take',id:drop.id}))
 assert.equal(s.event,null);assert.equal(h.room,0);frame()
}
for(const event of ['startSurvive','startTrial']){
 const {s,advance,frame}=setup(8,event)
 advance(event==='startTrial'?9.05:10);frame()
 // The transition purges buffs, so isolate the patrol clock after arrival.
 for(const h of s.heroes)h.invulnerable=300
 assert.equal(new Set(s.heroes.map(h=>h.room)).size,event==='startTrial'?8:1)
 if(event==='startTrial'){
  for(const h of s.heroes){
   assert.equal(h.kills,0)
   assert.equal(h.goodsKills,0)
   assert.equal(s.enemies.filter(e=>e.train&&e.room===h.room).length+h.lumber/map.training.reward,10)
  }
 }
 else {advance(61);assert(s.enemies.find(e=>e.patrol)?.power>1)}
 advance(195);assert.equal(s.event,null);assert(s.heroes.every(h=>!h.room));frame()
}
console.log('OK · 5 modes, reserve, 4 arenas, 2 duels and loot, survival and training')
