import {app} from '@azure/functions';
import {ADMIN_MAIL,id,secret,digest,validateRequest,billing,cancellationFee,link} from './domain.js';
import {db,setup,key,outbox,transaction,createRequest,get,save,slots,allBookings,findToken,changeDays,updateAction} from './store.js';
import {sendMail} from './mail.js';

const now=()=>new Date().toISOString();
const reply=(status,body)=>({status,jsonBody:body,headers:{'Cache-Control':'no-store'}});
const safe=fn=>async(req,ctx)=>{try{await setup();return await fn(req,ctx)}catch(e){ctx.error('Booking request failed',e.message);return reply(e.statusCode===409?409:503,{error:e.statusCode===409?'Ajankohta ei ole enää vapaa':'Palvelu ei ole käytettävissä'})}};
const admin=req=>{try{const raw=req.headers.get('x-ms-client-principal');if(!raw)return false;const p=JSON.parse(Buffer.from(raw,'base64').toString('utf8'));return p.userRoles?.includes('maja_admin')===true&&Boolean(p.userId)}catch{return false}};
const publicRecord=r=>({id:r.rowKey.slice(2),start:r.start,end:r.end,status:r.status,name:r.name,email:r.email,phone:r.phone,notes:r.notes,priceCents:r.priceCents||0});
const adminBookingLink=bookingId=>{const base=process.env.PUBLIC_BASE_URL;if(!base||!/^https:\/\//.test(base))throw Error('Missing public base URL');return `${base.replace(/\/$/,'')}/kasittele-varauksia.html?id=${encodeURIComponent(bookingId)}`};

// Managed Static Web Apps Functions support HTTP triggers only. Each HTTP operation
// delivers only messages created by that operation; it never drains the entire queue.
// A Graph response with an unknown outcome remains 'sending' for human review.
async function deliver(messageId,ctx){
 let m;
 try{m=await db().getEntity('BOOK',messageId)}catch(e){ctx.error('Mail lookup failed',messageId,e.message);return 'lookup-failed'}
 if(m.status!=='queued')return m.status;
 const claimed={...m,status:'sending',attempts:(m.attempts||0)+1,claimedAt:now()};
 try{await db().updateEntity(claimed,'Replace',{etag:m.etag})}
 catch(e){ctx.error('Mail claim failed',messageId,e.message);return 'claim-failed'}
 try{await sendMail(m.to,m.subject,m.body)}
 catch(e){ctx.error('Mail outcome unknown; manual reconciliation required',messageId,e.message);return 'sending'}
 try{
  const current=await db().getEntity('BOOK',messageId);
  if(current.status!=='sending')return current.status;
  current.status='sent';current.sentAt=now();
  await db().updateEntity(current,'Replace',{etag:current.etag});
  return 'sent';
 }catch(e){ctx.error('Mail sent but state update failed',messageId,e.message);return 'sending'}
}
async function deliverCreated(messages,ctx){return Promise.all(messages.map(m=>deliver(m.rowKey,ctx)))}

app.http('availability',{route:'availability',methods:['GET'],authLevel:'anonymous',handler:safe(async()=>reply(200,{intervals:await slots()}))});
app.http('reservations',{route:'reservations',methods:['POST'],authLevel:'anonymous',handler:safe(async(req,ctx)=>{
 if(Number(req.headers.get('content-length')||0)>6000)return reply(413,{error:'Liian suuri pyyntö'});
 let p;try{p=validateRequest(await req.json())}catch{return reply(400,{error:'Tarkista yhteystiedot ja ajankohta'})}
 const uuid=id(),r={...key(uuid),start:p.start,end:p.end,name:p.name,email:p.email,phone:p.phone,party:p.party,notes:p.notes,status:'requested',createdAt:now()};
 const mail=outbox(ADMIN_MAIL,'Uusi majan varauspyyntö',`Varausnumero ${uuid}\n${p.start} - ${p.end}\nVaraaja: ${p.name}\nSähköposti: ${p.email}\nPuhelin: ${p.phone}\nLisätiedot: ${p.notes}\nKäsittele varaus: ${adminBookingLink(uuid)}\nKirjaudu hyväksyjäksi kutsutulla Microsoft-tunnuksella.`);
 await createRequest(r,p.nights,mail);
 const [delivery]=await deliverCreated([mail],ctx);
 return reply(201,{id:uuid,notificationStatus:delivery==='sent'?'sent':'needs-attention'});
})});
app.http('adminList',{route:'maja-admin-reservations',methods:['GET'],authLevel:'anonymous',handler:safe(async req=>admin(req)?reply(200,{reservations:(await allBookings()).map(publicRecord)}):reply(403,{error:'Ei käyttöoikeutta'}))});
app.http('adminDecision',{route:'maja-admin-decision',methods:['POST'],authLevel:'anonymous',handler:safe(async(req,ctx)=>{
 if(!admin(req))return reply(403,{error:'Ei käyttöoikeutta'});
 const p=await req.json();if(typeof p.id!=='string'||!/^[-a-f0-9]{36}$/i.test(p.id))return reply(400,{error:'Virheellinen varausnumero'});
 const r=await get(p.id);if(r.status!=='requested')return reply(409,{error:'Pyyntö on jo käsitelty'});
 if(p.decision==='reject'){
  r.status='rejected';r.decidedAt=now();const ops=await changeDays(r,'delete');
  const mail=outbox(r.email,'Majan varauspyyntö',`Hei ${r.name},\n\nValitettavasti varauspyyntöä ajalle ${r.start} - ${r.end} ei voida hyväksyä.\n\nYstävällisin terveisin\nLänsi-Hollolan Erämiehet ry`);
  await transaction([updateAction(r),...ops,['create',mail]]);
  const [delivery]=await deliverCreated([mail],ctx);return reply(200,{status:'rejected',notificationStatus:delivery});
 }
 if(p.decision!=='approve')return reply(400,{error:'Virheellinen päätös'});
 const cents=Number(p.priceCents);if(!Number.isSafeInteger(cents)||cents<1||cents>100000000)return reply(400,{error:'Virheellinen hinta'});
 const code=secret();r.status='offered';r.priceCents=cents;r.offerHash=digest(code);r.offerExpires=new Date(Date.now()+48*3600000).toISOString();r.decidedAt=now();
 const mail=outbox(r.email,'Metsästysmajan vuokratarjous',`Hei ${r.name},\n\nMaja ja sauna ${r.start} - ${r.end}\nKokonaishinta: ${(cents/100).toFixed(2)} euroa.\n\nHyväksy tarjous ja anna laskutustiedot 48 tunnin kuluessa:\n${link('hyvaksy-varaus.html',code)}\n\nYli 7 vrk ennen varausta peruutus on maksuton, enintään 7 vrk ennen peruutusmaksu on 50 %.\n\nLänsi-Hollolan Erämiehet ry`);
 await save(r,[mail]);const [delivery]=await deliverCreated([mail],ctx);return reply(200,{status:'offered',notificationStatus:delivery});
})});
app.http('offer',{route:'offer',methods:['GET'],authLevel:'anonymous',handler:safe(async req=>{const r=await findToken(req.query.get('token'),'offerHash');return !r||r.status!=='offered'||r.offerExpires<now()?reply(404,{error:'Tarjous ei ole voimassa'}):reply(200,{start:r.start,end:r.end,priceCents:r.priceCents,expires:r.offerExpires})})});
app.http('accept',{route:'accept',methods:['POST'],authLevel:'anonymous',handler:safe(async(req,ctx)=>{
 const p=await req.json(),r=await findToken(p.token,'offerHash');if(!r||r.status!=='offered'||r.offerExpires<now())return reply(409,{error:'Tarjous ei ole voimassa'});
 let info;try{info=billing(p)}catch{return reply(400,{error:'Täytä pakolliset laskutustiedot ja hyväksy ehdot'})}
 const cancel=secret();Object.assign(r,info,{status:'confirmed',acceptedAt:now(),offerHash:'',cancelHash:digest(cancel),termsVersion:'1'});
 const ops=await changeDays(r,'update','confirmed');
 const invoice=outbox(ADMIN_MAIL,'Vahvistettu majavaraus - laskutustiedot',`Varaus ${r.rowKey.slice(2)}\n${r.start} - ${r.end}\nSovittu hinta ${(r.priceCents/100).toFixed(2)} euroa\nLaskutettava ${info.billingName}\n${info.address}\n${info.postalCode} ${info.city}\nLaskutussähköposti ${info.billingEmail}\nY-tunnus ${info.companyId}`);
 const confirmation=outbox(r.email,'Majavaraus vahvistettu',`Varaus ${r.start} - ${r.end} on vahvistettu. Hinta ${(r.priceCents/100).toFixed(2)} euroa.\nPeruutus: ${link('peru-varaus.html',cancel)}`);
 await transaction([updateAction(r),...ops,['create',invoice],['create',confirmation]]);
 const deliveries=await deliverCreated([invoice,confirmation],ctx);return reply(200,{status:'confirmed',notificationStatus:deliveries});
})});
app.http('cancellation',{route:'cancellation',methods:['GET'],authLevel:'anonymous',handler:safe(async req=>{const r=await findToken(req.query.get('token'),'cancelHash');return !r||r.status!=='confirmed'?reply(404,{error:'Varausta ei löydy'}):reply(200,{start:r.start,end:r.end,feeCents:cancellationFee(r.priceCents,r.start)})})});
app.http('cancel',{route:'cancel',methods:['POST'],authLevel:'anonymous',handler:safe(async(req,ctx)=>{
 const p=await req.json(),r=await findToken(p.token,'cancelHash');if(!r||r.status!=='confirmed')return reply(409,{error:'Varaus ei ole peruttavissa'});
 const amount=cancellationFee(r.priceCents,r.start);r.status='cancelled';r.cancelHash='';r.cancelledAt=now();r.cancellationFeeCents=amount;
 const ops=await changeDays(r,'delete');
 const mail=outbox(ADMIN_MAIL,'Majavarauksen peruutus',`Varaus ${r.rowKey.slice(2)} peruttu. Peruutusmaksu ${(amount/100).toFixed(2)} euroa. Tarkista laskun hyvitys.`);
 const receipt=outbox(r.email,'Majavaraus peruttu',`Varaus ${r.start} - ${r.end} on peruttu. Peruutusmaksu ${(amount/100).toFixed(2)} euroa.`);
 await transaction([updateAction(r),...ops,['create',mail],['create',receipt]]);
 const deliveries=await deliverCreated([mail,receipt],ctx);return reply(200,{feeCents:amount,notificationStatus:deliveries});
})});
app.http('adminMailQueue',{route:'maja-admin-mail-queue',methods:['GET'],authLevel:'anonymous',handler:safe(async req=>{
 if(!admin(req))return reply(403,{error:'Ei käyttöoikeutta'});
 const messages=[];for await(const m of db().listEntities({queryOptions:{filter:"PartitionKey eq 'BOOK'"}}))if(m.rowKey.startsWith('M_')&&m.status!=='sent')messages.push({id:m.rowKey,status:m.status,attempts:m.attempts,to:m.to,subject:m.subject,claimedAt:m.claimedAt||null});
 return reply(200,{messages});
})});
app.http('adminResolveMail',{route:'maja-admin-resolve-mail',methods:['POST'],authLevel:'anonymous',handler:safe(async(req,ctx)=>{
 if(!admin(req))return reply(403,{error:'Ei käyttöoikeutta'});
 const p=await req.json();if(typeof p.id!=='string'||!/^M_[0-9a-f-]{36}$/.test(p.id)||!['mark-sent','retry'].includes(p.action))return reply(400,{error:'Virheellinen pyyntö'});
 const m=await db().getEntity('BOOK',p.id);if(m.status!=='sending')return reply(409,{error:'Vain epäselvä lähetys voidaan selvittää'});
 if(p.confirmedByOperator!==true)return reply(400,{error:'Vahvista sähköpostin toimitustila ennen päätöstä'});
 m.status=p.action==='mark-sent'?'sent':'queued';m.resolvedAt=now();await db().updateEntity(m,'Replace',{etag:m.etag});
 if(p.action==='retry')return reply(200,{status:await deliver(p.id,ctx)});
 return reply(200,{status:m.status});
})});
// HTTP-only replacement for the old timer: manual admin processing of existing queued
// messages. This endpoint never sends messages already marked 'sending' or 'sent'.
app.http('adminSendQueued',{route:'maja-admin-send-queued',methods:['POST'],authLevel:'anonymous',handler:safe(async(req,ctx)=>{
 if(!admin(req))return reply(403,{error:'Ei käyttöoikeutta'});
 const messages=[];for await(const m of db().listEntities({queryOptions:{filter:"PartitionKey eq 'BOOK'"}}))if(m.rowKey.startsWith('M_')&&m.status==='queued')messages.push(m.rowKey);
 const results=[];for(const messageId of messages.slice(0,25))results.push({id:messageId,status:await deliver(messageId,ctx)});
 return reply(200,{results,remainingPossible:messages.length>25});
})});
// Offer expiration is invoked by an authorized HTTP request; managed SWA Functions
// cannot run a timer trigger. This endpoint is not called automatically.
app.http('adminExpireOffers',{route:'maja-admin-expire-offers',methods:['POST'],authLevel:'anonymous',handler:safe(async(req,ctx)=>{
 if(!admin(req))return reply(403,{error:'Ei käyttöoikeutta'});
 let expired=0;for(const r of await allBookings()){
  if(r.status!=='offered'||r.offerExpires>=now())continue;
  try{r.status='expired';r.offerHash='';const ops=await changeDays(r,'delete');const mail=outbox(ADMIN_MAIL,'Majavarauksen tarjous vanhentunut',`Varaus ${r.rowKey.slice(2)} vapautettu kalenterista.`);await transaction([updateAction(r),...ops,['create',mail]]);await deliver(mail.rowKey,ctx);expired++}
  catch(e){ctx.error('Expiration failed',r.rowKey,e.message)}
 }
 return reply(200,{expired});
})});
