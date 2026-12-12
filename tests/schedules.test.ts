import test from 'node:test';
import assert from 'node:assert/strict';
import {Scheduler} from '../server/tools/schedules.ts';

test('stored schedules list and dispatch by instant, keeping ties in store order',async()=>{
 const rows=[
  {id:'later',nextRunAt:'2026-01-01T08:00:00-05:00',timeZone:'America/New_York'},
  {id:'first',nextRunAt:'2026-01-01T14:00:00+02:00',timeZone:'Europe/Helsinki'},
  {id:'tie',nextRunAt:'2026-01-01T12:00:00Z',timeZone:'UTC'},
 ].map(row=>({...row,enabled:true,conversationId:'chat',prompt:row.id}));
 const store={list:(table:string)=>table==='schedules'?rows:[],get:()=>({}),put:()=>{}};
 const sent:string[][]=[];
 const queue={enqueue:({content,timeZone}:{content:string,timeZone:string})=>{
  sent.push([content,timeZone]);
  return {queueId:content};
 }};
 const app={store,ephemeral:new Map([['messageQueue',queue]])};
 const scheduler=new Scheduler(app as any,()=>Date.parse('2026-01-01T15:00:00Z'));
 assert.deepEqual(scheduler.list('chat').map(s=>s.id),['first','tie','later']);
 await scheduler.tick();
 assert.deepEqual(sent,[['first','Europe/Helsinki'],['tie','UTC'],['later','America/New_York']]);
});
