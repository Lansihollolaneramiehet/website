import {TableClient} from '@azure/data-tables';
import {days,id} from './domain.js';
let client;
export function db(){if(!client){const connection=process.env.TABLES_CONNECTION_STRING;if(!connection)throw Error('Missing TABLES_CONNECTION_STRING');client=TableClient.fromConnectionString(connection,'Majavaraukset')}return client}
export async function setup(){try{await db().createTable()}catch(e){if(e.statusCode!==409)throw e}}
export const key=uuid=>({partitionKey:'BOOK',rowKey:'R_'+uuid});
export const outbox=(to,subject,body)=>({partitionKey:'BOOK',rowKey:'M_'+id(),to,subject,body,status:'queued',attempts:0,createdAt:new Date().toISOString()});
export async function transaction(actions){if(actions.length>100)throw Error('Transaction too large');await db().submitTransaction(actions)}
export function updateAction(entity){return ['update',entity,'Replace',{etag:entity.etag}]}
export function deleteAction(entity){return ['delete',{partitionKey:entity.partitionKey,rowKey:entity.rowKey,etag:entity.etag}]}
export async function getMail(rowKey){return db().getEntity('BOOK',rowKey)}
export async function createRequest(r,nights,message){await transaction([['create',r],...nights.map(day=>['create',{partitionKey:'BOOK',rowKey:'D_'+day,reservationId:r.rowKey.slice(2),status:'pending'}]),['create',message]])}
export async function get(uuid){return db().getEntity('BOOK','R_'+uuid)}
export async function save(r,extra=[]){await transaction([updateAction(r),...extra.map(x=>['create',x])])}
export async function slots(){const result=[];for await(const x of db().listEntities({queryOptions:{filter:"PartitionKey eq 'BOOK'"}})){if(x.rowKey.startsWith('D_')){const start=x.rowKey.slice(2);const end=new Date(Date.parse(start+'T00:00:00Z')+86400000).toISOString().slice(0,10);result.push({start,end,status:x.status==='confirmed'?'busy':'pending'})}}return result}
export async function allBookings(){const result=[];for await(const x of db().listEntities({queryOptions:{filter:"PartitionKey eq 'BOOK'"}}))if(x.rowKey.startsWith('R_'))result.push(x);return result}
export async function findToken(value,field){if(typeof value!=='string'||value.length<32)return null;const {digest}=await import('./domain.js');const target=digest(value);for(const r of await allBookings())if(r[field]===target)return r;return null}
export async function changeDays(r,action,status){const dates=days(r.start,r.end);const ops=[];for(const day of dates){const row=await db().getEntity('BOOK','D_'+day);if(row.reservationId!==r.rowKey.slice(2))throw Error('Slot ownership mismatch');if(action==='delete')ops.push(deleteAction(row));else ops.push(updateAction({...row,status}))}return ops}
