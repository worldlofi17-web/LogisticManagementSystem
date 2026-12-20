import {PGlite} from '@electric-sql/pglite'
const pg=new PGlite()
await pg.waitReady
let lock=Promise.resolve()
export const db={
 async connect(){
  const prev=lock
  let release
  lock=new Promise(r=>release=r)
  await prev
  return {query:(sql,args)=>pg.query(sql,args),release}
 },
 async query(sql,args){
  const c=await db.connect()
  try{return args?await c.query(sql,args):await pg.exec(sql)}finally{c.release()}
 }
}
