const fs=require('fs'),path=require('path'),cp=require('child_process'),assert=require('assert/strict')
process.chdir(__dirname);let dir=fs.mkdtempSync(path.join(__dirname,'qa-'));process.env.STUDIO_TEST=path.join(dir,'test.db')
let {db,read,save}=require('./store.cjs'),s=read()
assert.equal(s.cases.length,44)
const run=(...args)=>JSON.parse(cp.execFileSync(process.execPath,['agent.cjs',...args],{encoding:'utf8'}))
const all=s.cases.filter(c=>c.id.startsWith('SMK'))
let count=0,n=0
for(let c of all){let ops=c.apiChain.flatMap(x=>x.operations);count+=ops.length;n+=c.prototypePath.steps.length;let patch={id:c.id,rev:read().rev,changes:{notes:'QA',apiChain:c.apiChain,prototypePath:c.prototypePath,bindings:{api:Object.fromEntries(ops.map(o=>[o,{expect:{code:0}}]))}},mock:Object.fromEntries(ops.map(o=>[o,{code:0}]))}
let f=path.join(dir,'test.json');fs.writeFileSync(f,JSON.stringify(patch));run('patch',c.id,f);let result=run('mock',c.id)
assert.equal(result.steps.length,ops.length+c.prototypePath.steps.length)
assert.equal(run('get',c.id).case.notes,'QA')}
assert.throws(()=>save(s));console.log({cases:all.length,api:count,pathChecks:n,conflict:'OK',db:process.env.STUDIO_TEST})
