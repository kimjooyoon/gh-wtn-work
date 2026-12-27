import a from 'node:assert/strict'
import {graph,request,review,interest} from './wtn.work.batch.mjs'
const url='https://github.com/fiction/example/issues/',one=url+'1'
const repo={nameWithOwner:'fiction/example',isArchived:false,isDisabled:false,isPrivate:false}
const make=i=>({__typename:'Issue',number:i,url:url+i,state:'OPEN',locked:false,labels:{totalCount:0,nodes:[]},assignees:{totalCount:0}})
function groups(urls){return Array.from(request(urls).query.matchAll(/\b(r\d+_[a-f0-9]+):repository/g),m=>m[1])}
function sample(n){
 const urls=Array.from({length:n},(_,i)=>url+(i+1)),[key]=groups(urls)
 const value={...repo};urls.forEach((_,i)=>value['i'+(i+1)]=make(i+1))
 return {urls,response:{data:{[key]:value}}}
}
let tested=0
function assess(s,type){
 const v=review(s)
 a.equal(v.decision,type);a(!v.start&&!v.pay&&!v.claim&&!v.payment_verified&&v.eligibility===null)
 if(type==='hold')a.deepEqual(v.results,[])
 tested++;return v
}
for(let i=1;i<=100;i++){
 const s=sample(i),v=assess(s,'review_only')
 a.equal(v.results.length,i);a.equal(v.unique_destinations,i);a.equal(v.counts.review_terms,i);a.equal(v.repositories,1)
}
const data=sample(2),key=groups(data.urls)[0]
const altered=fn=>{const s=structuredClone(data);fn(s.response.data[key],s);return s}
for(const f of [p=>p.isPrivate=true,p=>p.i2=null,p=>p.i2.number=1,p=>p.i1.__typename=null,p=>p.i2.url=one,p=>p.i2.labels=null,p=>p.i1.assignees.totalCount=-1,p=>p.i1.state='X',p=>delete p.i1.locked,p=>p.i1.labels.totalCount=2,(_,s)=>s.response.errors=[{}],(_,s)=>s.urls.reverse(),(_,s)=>s.response.data={}])assess(altered(f),'hold')
for(const [f,code] of [[p=>p.isArchived=true,2],[p=>p.isDisabled=true,5],[p=>p.i1.state='CLOSED',1],[p=>p.i1={__typename:'PullRequest',number:1,url:one.replace('/issues/','/pull/')},3]]){
 a.equal(assess(altered(f),'review_only').results[0].code,code)
}
const check=assess(altered(p=>{p.i1.assignees.totalCount=1;p.i1.locked=true;p.i1.labels={totalCount:13,nodes:Array.from({length:12},()=>({name:'Rewarded'}))}}),'review_only')
a.deepEqual(check.results[0].flags,['locked','assigned','rewarded_label','label_window'])
const urls=[one,one,one.replace('fiction','fiction2')],k=groups(urls)
a.equal(k.length,2);a.equal(request(urls).query.match(/issueOrPullRequest/g).length,2)
const join=assess({urls,response:{data:Object.fromEntries(k.map(q=>[q,{...repo,i1:make(1)}]))}},'review_only')
a.deepEqual(join.results.map(x=>x.first),[0,0,0]);a.equal(join.unique_destinations,1)
const invalid=[null,{},[],Array(101).fill(one),['x'],[one+'?x'],[one+'#x'],[one+'\n'],[url+'0'],[one.replace('example','..')],[one.replace('github.com','example.invalid')],[one.replace('issues','pull')]]
for(const x of invalid)a.throws(()=>request(x))
a(!graph.network&&!graph.credentials&&!graph.storage&&!interest.order&&!interest.accepts_payment&&!interest.auto_post)
a.deepEqual(interest.feedback.signals.map(x=>JSON.parse(x.body).choice),[1,2,3,4])
console.log(JSON.stringify({v:1,network:false,batches:tested,rejected_inputs:invalid.length,partial_holds:true,kept_duplicate_rows:true,credentials:false,pay:false}))
