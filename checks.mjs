import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {db} from './db.mjs'
const company='check-'+randomUUID()
let cookie='',version=0
async function call(a,b={},status=200){
 const r=await fetch('http://127.0.0.1:4173/api/'+a,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json','X-Zeram':'1'},body:JSON.stringify({...b,version})})
 const res=await r.json()
 assert.equal(r.status,status,a+' '+(res.error||''))
 if(a==='register')cookie=r.headers.get('set-cookie').split(';')[0]
 else if(a==='state')version=res.version
 else if(status===200)version++
 return res
}
try{
 const user={name:'Test',email:randomUUID()+'@example.com',password:randomUUID(),company}
 await call('register',user)
 const org=(await call('state')).id
 const job={customer:'ABC',origin:'Delhi',destination:'Pune',driver:'Raj',vehicle:'ABC123',due:'2030-01-01',freight:100,tax:5}
 await call('book',job)
 const id=(await call('state')).data.jobs[0].id
 await call('edit',{...job,id,customer:'New'})
 await call('cancel',{id,reason:'Test'})
 await call('book',job)
 const {data}=await call('state')
 assert.equal(data.cancelled[0].customer,'New')
 assert.equal(data.jobs[0].number,1002)
 await db.query("insert into zeram.license values($1,'Test',1,current_date+5)",[org])
 await call('member',{...user,email:randomUUID()+'@example.com',role:'Manager'},400)
 await db.query("update zeram.license set until_date=current_date-5 where org=$1",[org])
 await call('book',job,403)
 assert.equal((await call('state')).expired,true)
 console.log('Booking edits, cancellation, numbering, seat cap and expiry passed')
}finally{
 await db.query('delete from zeram.org where name=$1',[company])
 await db.end()
}
