const {db,read}=require('./store.cjs')
let rev=read().rev
db.exec('BEGIN IMMEDIATE')
try{db.prepare('insert into meta values(?,?)').run('probe-'+Date.now(),'check')}finally{db.exec('ROLLBACK')}
console.log('rollback OK',rev===read().rev)
