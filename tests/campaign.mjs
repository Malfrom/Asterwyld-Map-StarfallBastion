// Run from the map project with node tests/campaign.mjs [path/to/Realtime] [--all].
import assert from 'node:assert/strict'
import {readFileSync as read} from 'node:fs'
import {pathToFileURL} from 'node:url'
const engine=process.argv.slice(2).find(arg=>arg!=='--all')||'../Asterwyld-Battle/Realtime'
const web=pathToFileURL(engine+'/web/')
const {createCampaign}=await import(new URL('campaign.mjs',web))
const {pack,unpack}=await import(new URL('siege-wire.mjs',web))
const [map,roster,goods]=['campaign','roster','goods'].map(v=>
  JSON.parse(read(new URL('../map/'+v+'.json',import.meta.url))))

// Control only the sequence of random rolls. The simulation owns every state change.
function replay(kinds){
  let seed=42
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const players=kinds.map((kind,i)=>({kind,name:kind,id:'p'+i}))
  const c=createCampaign(map,roster,goods,players,'normal')
  const s=c.state
  // This route plans attacks on distant units from the first frame.
  if(s.vision)assert(c.command(players[0].id,{type:'fog',enabled:false}))
  const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  const nearest=(a,targets)=>targets.slice().sort((x,y)=>d(a,x)-d(a,y))[0]
  const actions={}
  const required=new Set(['focus','go','learn','auto','buy'])
  // Exercise the host's lane controls as well as full-width defense.
  const narrow=[2,3,4,6,7].includes(players.length)
  if(narrow)required.add('closeLane')
  // Both solo and eight-player runs must cover healing, books and the market.
  // Other teams may destroy the towers before anyone can afford the trip.
  if(players.length===1||players.length===8)for(const key of ['use','books','portal'])required.add(key)
  function think(h,i){
   const send=(type,opt={})=>{
    if(type==='books'||type==='use')required.add(type)
    if(type==='portal'){
     const [x,y]=map.portals[opt.id].from
     if(d(h,{x,y})<=390&&!h.room)required.add(type)
    }
    const ok=c.command(h.id,{type,...opt})
    if(ok)actions[type]=(actions[type]||0)+1
    return ok
   }
   const buy=item=>send('buy',{shop:'ngme',item})
   if(!h.hp||h.benched)return
   if(!h.auto)send('auto')
   if(!i)buy('pghe')
   // Have a reserve scout the market while the first wave is still distant.
   if(players.length===8&&h.index===7&&s.time<30&&!actions.portal){
    if(!send('portal',{id:1})){
     if(!h.path.length)send('go',{x:-1152,y:-9472})
     return
    }
    assert(send('portal',{id:0}))
   }
   // Save for splash damage and take the southern portal to the market.
   // In the trio buy extra attribute books before leaving the core.
   if(!h.bag.some(a=>a?.id==='skrt')&&s.stage==='towers'&&h.maxHp>(players.length===3?37000:17000)){
    if(h.gold>=75000){
     if(h.y<-12300){
      if(h.bag.every(Boolean))send('drop',{slot:5})
      if(send('buy',{shop:'n01M',item:'skrt'}))send('portal',{id:0})
      else assert.fail('Market purchase failed: '+h.notice)
      return
     }
     if(!send('portal',{id:1})&&!h.path.length)send('go',{x:-1152,y:-9472})
     return
    }
   }else if(h.gold>=50000)send('books')
   const dose=h.bag.findIndex(s=>s?.id==='pghe')
   if(h.hp<h.maxHp*.55&&dose>=0)send('use',{slot:dose})
   if(dose<0&&h.gold>=200)buy('pghe')
   if(h.kind==='Udre'&&h.points>0)send('learn',{slot:h.skills.findIndex(a=>a.id==='A0A5')})
   for(const [slot,a] of h.skills.entries())if(h.points&&!a.fixed&&a.required<=h.level&&a.rank<a.max)send('learn',{slot})
   const enemies=s.enemies.filter(e=>e.hp>0&&!e.aura&&e.room===(h.room||0)&&(!e.regional||d(h,e)<850))
   const close=nearest(h,enemies)
   if(s.event){
    if(!h.saved)return
    if(s.event.kind==='survival')return
    if(close&&close.id!==h.focus)send('focus',{id:close.id})
    return
   }
   if(s.stage==='scene')return
   // Intercept attackers at the core before fighting the defender at the gate.
   const mobile=nearest(s.core,enemies.filter(e=>!e.regional))
   if(s.stage==='crossing'&&mobile){
    if(mobile.id!==h.focus)send('focus',{id:mobile.id})
    return
   }
   // Clear the siege formation before leaving the core for the next objective.
   if(s.stage==='entry'&&mobile){
    if(d(h,s.core)>230&&!h.path.length)send('go',{x:s.core.x,y:s.core.y})
    if(d(h,mobile)>1600&&s.time%10<.5)send('focus',{id:mobile.id})
    return
   }
   if(map.route[s.stage]){
    if(!h.path.length){
     const target=nearest(h,s.targets)
     if(target)send('go',target)
    }
    return
   }
   if(['countdown','siege'].includes(s.stage)){
    if(d(h,s.core)>420&&!h.path.length)send('go',{x:s.core.x,y:s.core.y})
    return
   }
   let target
   if(s.stage==='towers'){
    if(h.maxHp<50000){
     const safe={x:-240,y:-8180}
     if(d(safe,h)>180&&!h.path.length)send('go',safe)
     return
    }
    target=nearest(h,enemies.filter(e=>e.north))
   }
   if(s.stage==='defense'){
    if(narrow&&h.index===0&&s.lanes>1&&s.time<30)send('closeLane')
    // Hold each active approach until the first attribute upgrades.
    if(s.time<580&&players.length<8&&(!narrow||h.index===0)){
     const [x,y]=map.director.lanes[h.index].xy
     const side=Math.abs(x)>2000
     const choke={x:side?Math.sign(x)*2400:x,y:side?y:-8704+Math.sign(y+8704)*2400}
     if(d(choke,h)>150&&!h.path.length)send('go',choke)
     return
    }
    // Keep reserves at the core while the other heroes push out.
    if((narrow&&s.time<580)||(kinds.length===8&&h.index>=6)){
     if(d(s.core,h)>135&&!h.path.length)send('go',{x:s.core.x,y:s.core.y})
     return
    }
    const breach=nearest(s.core,enemies.filter(e=>!e.link))
    if(breach&&d(breach,s.core)<1100)target=breach
    else target=nearest(h,enemies.filter(e=>e.link))
   }
   if(s.stage==='final')target=nearest(h,enemies.filter(e=>!e.post&&!e.final))??nearest(h,enemies.filter(e=>e.post))
   target??=close
   if(target&&(target.id!==h.focus||(!h.path.length&&d(h,target)>h.range+95)))send('focus',{id:target.id})
  }
  const stages=new Set()
  let peak=0
  // Match the browser's 20 Hz simulation. Issue commands twice per second.
  for(let i=0;i<72000&&s.phase==='fight';i++){
    if(i%10===0)for(const h of s.heroes)think(h,i)
    c.step(.05)
    if(i%40===0||!stages.has(s.stage)){
      const message=JSON.stringify({type:'state',state:pack(s)})
      peak=Math.max(peak,Buffer.byteLength(message))
      assert(peak<=65536,'Oversized state at '+s.time)
      const received=unpack(JSON.parse(message).state,players,map,roster,goods)
      assert(received,'Rejected state at '+s.time+' in '+s.stage)
      assert.equal(received.heroes.length,players.length)
    }
    stages.add(s.stage)
  }
  assert.equal(s.phase,'won',kinds.length+' players at '+s.time+'s: '+s.stage)
  assert(s.core.hp>0)
  for(const key of ['defense','crossing','towers','siege','firstBoss','guardian1','guardian2',
    'guardian3','guardian4','northTrial','hall','duel','final','results'])assert(stages.has(key),key)
  for(const key of required)assert(actions[key]>0,players.length+' players: '+key)
  console.log('OK · normal · '+players.length+' player(s) · '+Math.round(s.time)+' s · '+
    Math.round(s.core.hp)+' core HP · peak sample '+peak+' B')
}

const random=Math.random
try{
  // The lead needs to cross a lane and still intercept the next breach.
  // Udre has 522 base speed before the map movement cap, a line attack and a summon that hits groups.
  const team=['Udre','Emoo','Ulic','Hpal','Obla','Oshd','Hblm','Harf']
  for(const n of (process.argv.includes('--all')?[1,2,3,4,5,6,7,8]:[1,8]))replay(team.slice(0,n))
}finally{Math.random=random}
