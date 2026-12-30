// Run from the Ops root. No task state is written by this check.
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = p => fs.readFileSync(p, 'utf8')
const base = '2026-12-30-ops-delivery-001'
const prefix = '2026-12-30-ops-plan-'
const dir = '.harness/tasks/'
const root = dir + base + '/'
const groups = new Map()
for (const [,key,deps] of read(root+'EXECUTION_QUEUE.md').matchAll(/^\|\s*(\d{3}|KUB-\d{2})\s*\|([^|]+)/gm)) {
  assert(!groups.has(key), key)
  groups.set(key, deps.trim()==='无'?[]:deps.trim().split('、'))
}
assert.equal(groups.size,25)
const tasks = new Map()
const gaps = read(root+'GAPS.md').split(/\r?\n/).filter(x=>/^\|\s*GAP-/.test(x))
const table = read(root+'WORK_BREAKDOWN.md')
assert.equal(gaps.length,20)
for (const id of [base,...fs.readdirSync(dir).filter(x=>x.startsWith(prefix)).sort()]) {
  const m = JSON.parse(read(dir+id+'/manifest.json'))
  const key = id===base?'001':id.slice(prefix.length).toUpperCase()
  assert.equal(m.taskId,id)
  assert(['planned','in-progress','completed','abandoned'].includes(m.status),id)
  assert.equal(m.linkage.taskPacket,m.taskDoc)
  assert(read(m.taskDoc).includes(id),id)
  for (const path of m.linkage.planRefs) assert(fs.existsSync(path),path)
  if (m.status==='completed') {
    for (const path of [m.linkage.reviewFile,m.linkage.summaryFile]) assert(fs.existsSync(path),path)
  }
  tasks.set(key,m)
}
assert.equal(tasks.size,107)
const lookup = key => {assert(tasks.has(key),key);return tasks.get(key)}
const last = group => group==='001'?group:[...tasks.keys()].filter(x=>x.startsWith(group+'-')).sort().at(-1)
const ready=[]
for(const [key,m] of tasks){
  if(key==='001')continue
  const group=key.slice(0,-3)
  assert.equal(m.workPackage,group)
  const n=Number(key.slice(-2))
  const deps=n===1?groups.get(group).map(last):[group+'-'+String(n-1).padStart(2,'0')]
  assert.deepEqual(m.dependencies,deps.map(d=>lookup(d).taskId),key)
  const rows=table.split('\n').filter(x=>x.includes('['+key+'](../../../'+m.taskDoc+')'))
  assert.equal(rows.length,1,key)
  assert.equal(rows[0].split('|')[5].trim(),deps.join('、')||'无',key)
  const unlocked=deps.every(d=>lookup(d).status==='completed')
  if(m.status==='planned'&&unlocked)ready.push(key)
  if(['completed','in-progress'].includes(m.status))assert(unlocked,key)
  assert.deepEqual(m.gapIds,gaps.filter(x=>x.includes('['+key+']')).map(x=>x.split('|')[1].trim()),key)
}
gaps.forEach((row,i)=>{
  assert.equal(row.split('|')[1].trim(),'GAP-'+String(i+1).padStart(2,'0'))
  const refs=[...row.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)]
  assert(refs.length,row)
  for(const [,key,path] of refs)assert.equal(path,'../../../'+lookup(key).taskDoc)
})
const visiting=new Set(),done=new Set()
function visit(key){
  if(done.has(key))return
  assert(!visiting.has(key),'cycle '+key)
  visiting.add(key)
  const m=lookup(key)
  for(const dep of m.dependencies)visit(dep===base?'001':dep.slice(prefix.length).toUpperCase())
  visiting.delete(key)
  done.add(key)
}
visit(last('015'))
assert.equal(done.size,tasks.size,'unreachable tasks')
console.log('25 packages / 106 slices plus 001 / 20 gaps. Ready:',ready.join(', ')||'none')
