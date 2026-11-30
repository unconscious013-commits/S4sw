const express=require('express'),http=require('http'),crypto=require('crypto'),fs=require('fs');
const {WebSocketServer}=require('ws'),{Pool}=require('pg');
const ROOM='079',GRACE=+process.env.GRACE_MS||30000;
const pool=new Pool({connectionString:process.env.DATABASE_URL});
const isMobile=ua=>/Android|iPhone|iPad|iPod|Mobile/i.test(ua||'');
const getSid=req=>(/(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie||'')||[])[1];
const send=(ws,o)=>ws.readyState===1&&ws.send(JSON.stringify(o));
const conns=new Map(); // participantId -> Set<ws>

const app=express();
app.disable('x-powered-by');
app.use(express.json({limit:'10kb'}));
// Phone-only gate (server side). Note: User-Agent can be spoofed.
app.use((req,res,next)=>isMobile(req.headers['user-agent'])?next()
  :res.status(403).send('CI0D works on phones only.'));
app.use(express.static('public'));

app.post('/api/join',async(req,res)=>{
  const pin=String(req.body.pin??''),name=String(req.body.username??'').trim().slice(0,24);
  if(pin!==ROOM)return res.status(400).json({error:'Invalid PIN'});
  if(!name)return res.status(400).json({error:'Choose a username'});
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(79)'); // serialises admission
    let sid=getSid(req);
    const p=sid&&(await c.query('SELECT * FROM participants WHERE session=$1',[sid])).rows[0];
    if(!p||!p.seated){
      const n=+(await c.query('SELECT count(*) FROM participants WHERE seated')).rows[0].count;
      if(n>=2){await c.query('ROLLBACK');
        return res.status(409).json({error:'ROOM FULL',detail:'This room already has two participants. You cannot access this conversation right now.'});}
    }
    if(p)await c.query('UPDATE participants SET seated=true,username=$2,last_seen=now() WHERE id=$1',[p.id,name]);
    else{sid=crypto.randomBytes(32).toString('hex');
      await c.query('INSERT INTO participants(session,username) VALUES($1,$2)',[sid,name]);}
    await c.query('COMMIT');
    res.setHeader('Set-Cookie',`sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${process.env.NODE_ENV==='production'?'; Secure':''}`);
    res.json({ok:true});
  }catch(e){await c.query('ROLLBACK').catch(()=>{});res.status(500).json({error:'Server error. Try again.'});}
  finally{c.release();}
});

const server=http.createServer(app);
const wss=new WebSocketServer({noServer:true,maxPayload:16*1024});
server.on('upgrade',async(req,socket,head)=>{
  try{
    const sid=getSid(req);
    if(!isMobile(req.headers['user-agent'])||!sid)throw 0;
    const p=(await pool.query('SELECT id,username FROM participants WHERE session=$1 AND seated',[sid])).rows[0];
    if(!p)throw 0;
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req,p));
  }catch{socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');socket.destroy();}
});

const MSG_SQL=`SELECT m.id,m.sender,p.username,m.content,m.reply_to,m.created_at,
  rm.content AS reply_content,rp.username AS reply_user
  FROM messages m JOIN participants p ON p.id=m.sender
  LEFT JOIN messages rm ON rm.id=m.reply_to LEFT JOIN participants rp ON rp.id=rm.sender`;
const presence=()=>{const online=[...conns.keys()];
  for(const s of conns.values())for(const w of s)send(w,{t:'presence',online});};
const broadcast=o=>{for(const s of conns.values())for(const w of s)send(w,o);};
async function history(ws,pid,before){
  const r=await pool.query(`${MSG_SQL} WHERE ($2::int IS NULL OR m.id<$2)
    AND NOT EXISTS(SELECT 1 FROM hidden h WHERE h.message_id=m.id AND h.participant_id=$1)
    ORDER BY m.id DESC LIMIT 50`,[pid,before||null]);
  send(ws,{t:'history',msgs:r.rows.reverse(),older:!!before});
}

wss.on('connection',async(ws,req,p)=>{
  const set=conns.get(p.id)||new Set();set.add(ws);conns.set(p.id,set);
  const rate=setInterval(()=>ws.n=0,10000);ws.n=0;
  send(ws,{t:'hello',me:p.id,username:p.username,room:ROOM});
  await history(ws,p.id);presence();
  ws.on('message',async raw=>{
    if(++ws.n>30)return;
    let m;try{m=JSON.parse(raw);}catch{return;}
    try{
      if(m.t==='send'){
        const txt=String(m.content??'').trim().slice(0,2000);if(!txt)return;
        let rt=null;
        if(m.replyTo)rt=(await pool.query('SELECT id FROM messages WHERE id=$1',[m.replyTo|0])).rows[0]?.id||null;
        const id=(await pool.query('INSERT INTO messages(sender,content,reply_to) VALUES($1,$2,$3) RETURNING id',[p.id,txt,rt])).rows[0].id;
        broadcast({t:'msg',cid:m.cid,msg:(await pool.query(`${MSG_SQL} WHERE m.id=$1`,[id])).rows[0]});
      }else if(m.t==='hide'){ // DELETE FOR ME
        await pool.query('INSERT INTO hidden(message_id,participant_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[m.id|0,p.id]);
        for(const w of conns.get(p.id))send(w,{t:'hidden',id:m.id|0});
      }else if(m.t==='rename'){
        const u=String(m.username??'').trim().slice(0,24);if(!u)return;
        await pool.query('UPDATE participants SET username=$2 WHERE id=$1',[p.id,u]);
        broadcast({t:'rename',id:p.id,username:u});
      }else if(m.t==='history')await history(ws,p.id,m.before|0);
      else if(m.t==='leave'){
        await pool.query('UPDATE participants SET seated=false WHERE id=$1',[p.id]);
        const s=conns.get(p.id);conns.delete(p.id);presence();for(const w of s)w.close();
      }
    }catch{send(ws,{t:'error',error:'Message failed. Please try again.'});}
  });
  ws.on('close',async()=>{
    clearInterval(rate);const s=conns.get(p.id);
    if(s){s.delete(ws);if(!s.size)conns.delete(p.id);}
    await pool.query('UPDATE participants SET last_seen=now() WHERE id=$1',[p.id]).catch(()=>{});
    presence();
  });
});

// Release seats after the reconnect grace period
setInterval(()=>pool.query(
  `UPDATE participants SET seated=false WHERE seated AND last_seen<now()-($1||' milliseconds')::interval AND id<>ALL($2::int[])`,
  [GRACE,[...conns.keys()]]).catch(()=>{}),5000);

(async()=>{
  await pool.query(fs.readFileSync(__dirname+'/schema.sql','utf8'));
  server.listen(process.env.PORT||3000,()=>console.log('CI0D running'));
})();
