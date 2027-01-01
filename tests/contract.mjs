import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

const {createEngine}=await import(pathToFileURL((process.argv[2] || '../Asterwyld-Engine/Realtime')+'/web/engine.mjs'))
const map=JSON.parse(readFileSync(new URL('../map/scenario.json',import.meta.url)))
const base=createEngine(map)
const players=[{id:'one',kind:'knight',name:'А'}]
const other=structuredClone(map)
other.waves=other.waves.slice(0,1)
Object.assign(other.waves[0],{count:1,pattern:['hound'],paths:[3]})
other.heroes.knight.damage=150
other.rules.gold=42
other.core.hp=555
const custom=createEngine(other)
const s=custom.createGame(players)
assert.equal(s.heroes[0].gold,42)
assert.equal(s.heroes[0].damage,150)
assert.equal(s.core,555)
custom.input(s,'one',{type:'next'})
custom.step(s,1/30)
assert.equal(s.enemies[0].lane,3)
assert.equal(s.enemies[0].kind,'hound')
for(let i=0;i<600;i++) custom.step(s,1/30)
assert.equal(s.phase,'won')
assert.equal(s.kills,1)
assert.equal(base.createGame(players).waves,6)
assert.equal(base.createGame(players).core,1000)
assert.throws(()=>createEngine({...map,api:2}))
other.waves[0].paths=[7]
assert.throws(()=>createEngine(other))
console.log('OK · Два независимых сценария, разные пути, герои, волны, экономика и ядро. Неверные API и путь отклонены.')
