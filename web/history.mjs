import {examples} from './examples.mjs';
export const storageKey='campus-assistant.v1';
// Keep preference and records in one atomic write. Read again before each mutation.
export function readStore(store) {
 const raw=store.getItem(storageKey);
 if(raw===null) return {enabled:false,rows:[]};
 const state=JSON.parse(raw);
 const validRow=r=>{
  if(!r||typeof r.id!=='string'||typeof r.at!=='string'||!Number.isFinite(Date.parse(r.at)))return false;
  if(r.version===1||r.version===3)return examples('en').some(e=>e.id===r.example);
  if(r.version===4)return ['sms','email'].includes(r.type)&&['clear','review','noClear'].includes(r.risk);
  return r.version===2&&['sms','email'].includes(r.type)&&['clear','review','noClear'].includes(r.risk)
   &&typeof r.summary==='string'&&r.summary.length>0;
 };
 if(typeof state?.enabled!=='boolean'||!Array.isArray(state.rows)||!state.rows.every(validRow))throw Error('readFail');
 return state;
}
export function changeStore(store,update) {
 const state=readStore(store);
 update(state);
 store.setItem(storageKey,JSON.stringify(state));
 return state;
}
