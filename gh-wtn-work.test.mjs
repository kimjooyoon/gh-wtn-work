import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {request} from './wtn.work.batch.mjs'
import a from 'node:assert/strict'
const script=fileURLToPath(new URL('gh-wtn-work',import.meta.url))
let checks=0
function call(args,obj,exit=0){
 const c=spawnSync(process.execPath,[script,...args],{input:obj===undefined?'':JSON.stringify(obj),encoding:'utf8',env:{},timeout:6000})
 a.equal(c.status,exit);a.equal(c.stderr,'')
 const value=JSON.parse(c.stdout)
 a.equal(c.stdout.trim().split('\n').length,1)
 if(exit){a.equal(value.decision,'hold');a.equal(value.pay,false);a.deepEqual(value.results,[])}
 checks++;return value
}
const graph=call([]);a.equal(graph.network_default,false);a.deepEqual(graph,call(['graph']))
a.equal(call(['offer']).accepts_payment,false)
a.equal(call(['example']).length,2)
const url='https://github.com/fiction/project/issues/1',other=url.replace('fiction','oldname')
const row={url,_jobbi:{lane:'agent',claims_open:true,reward:{amount:3}}}
const urls=[url,other,url],input={items:[{},row,{...row,url:'https://example.invalid/'},{...row,url:other},{...row,_jobbi:{...row._jobbi,claims_open:false}},{...row,_jobbi:{...row._jobbi,lane:'human'}},{...row,_jobbi:{...row._jobbi,reward:{amount:0}}},row]}
const q=call(['request'],input)
a.deepEqual(q,request(urls));a.deepEqual(q,call(['request'],urls))
a.equal((q.query.match(/issueOrPullRequest/g)||[]).length,2)
const names=Array.from(q.query.matchAll(/\b(r\d+_[a-f0-9]+):repository/g),m=>m[1])
const n={nameWithOwner:'fiction/project',isArchived:false,isDisabled:false,isPrivate:false,i1:{__typename:'Issue',number:1,url,state:'OPEN',locked:true,labels:{nodes:[],totalCount:0},assignees:{totalCount:1}}}
const data=Object.fromEntries(names.map(k=>[k,n]))
const replay=call(['replay'],{input,response:{data}})
a.equal(replay.live,false);a.equal(replay.source_rows,8);a.equal(replay.unique_destinations,1)
a.deepEqual(replay.results.map(r=>r.input_index),[1,3,7]);a.deepEqual(replay.results.map(r=>r.first_input_index),[1,1,1])
a(replay.results.every(r=>r.flags.includes('locked')&&r.flags.includes('assigned')))
a(!replay.start&&!replay.claim&&!replay.pay&&!replay.payment_verified)
const requestErrors=[[],['bogus'],Array(101).fill(url),{items:[]},{items:Array(101).fill(row)},[url+'?a=b'],[url+'#x'],[url.replace('github.com','example.invalid')],{items:[{...row,url:url+'/'}]}]
for(const invalid of requestErrors)call(['request'],invalid,2)
for(const response of [{data:{}},{data,errors:[{}]},{data:{...data,[names[0]]:{...n,isPrivate:true}}},{data:{...data,[names[0]]:null}}])call(['replay'],{input,response},2)
call(['replay'],{input:[url],response:{data}},2)
call(['not_a_command'],{},2);call(['graph','extra'],{},2)
console.log(JSON.stringify({v:1,checks,network:false,quote_sent:false,input_mapping:true,denied_partial:true,no_secret_input:true}))
