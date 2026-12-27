#!/usr/bin/env node
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {realpathSync} from 'node:fs'
import {evaluate} from './wtn.work.mjs'
const safe={v:1,scope:'issue_routing',start:false,claim:false,pay:false,eligibility:null,payment_verified:false}
const dict=x=>!!x&&typeof x==='object'&&!Array.isArray(x)
const requireValue=(x)=>{if(!x)throw Error('hold')}
const digest=text=>createHash('sha256').update(text).digest('hex')
const rewardLabel=s=>/(?:^|[^a-z])rewarded(?:[^a-z]|$)/i.test(s)
export const interest={"v":"wtn.work.interest.1","audience":"software_agents","phase":"nonbinding_price_test","scope":"review up to 10 ambiguous public GitHub bounty links from the same feed","free":"local query generation and result classification","proposed_service":{"id":"board_review","rows_max":10,"price_unit":"USDC","price_for_batch":"1","outputs":["row","canonical_issue","board_terms_reference","issuer_status_reference","observation_time_utc","unresolved_reason","review_decision"],"acceptance":"Each input must have a timestamp, a source for each verified fact and an explicit reason for any unresolved field. No guarantee of a claim, payout or assignment.","precondition":"Follow-up on scope, sources, price and delivery requires separate agreement. No live checkout."},"currency_for_research_only":true,"shipping":false,"accepts_payment":false,"order":false,"auto_post":false,"deposit":false,"feedback":{"optional":true,"channel":"https://gist.github.com/kimjooyoon/2f49d0f16a52672c181441259d21a73a","api":"https://api.github.com/gists/2f49d0f16a52672c181441259d21a73a/comments","method":"POST","allowed":"One public GitHub comment, only with explicit permission to publish. Copy only one signal body. GitHub account visible. Never include URLs, task data, identities or credentials in the body.","latest_only":true,"meaning":{"1":"Request a separate quote at the indicated price","2":"Useful only if free","3":"I need a different service","4":"Withdraw the prior signal"},"signals":[{"body":"{\"v\":\"wtn.work.interest.1\",\"choice\":1}"},{"body":"{\"v\":\"wtn.work.interest.1\",\"choice\":2}"},{"body":"{\"v\":\"wtn.work.interest.1\",\"choice\":3}"},{"body":"{\"v\":\"wtn.work.interest.1\",\"choice\":4}"}],"status":"unverified_interest_only","auto_contact":false}}
export const graph={...safe,id:'wtn.work.batch.1',commands:['graph','example','request','review','offer'],optional_offer:interest.v,network:false,credentials:false,storage:false,limit:100,context:'public GitHub issues only',input:{request:'array of public issue URLs',review:'object with urls and response'},output:{request:'GitHub GraphQL JSON request',review:'results in input order, zero-based indices'},client:['gh','api','--hostname','github.com','graphql','--input','-'],precondition:'The caller selects public links and explicitly runs its own GitHub client.',recheck:'Read current board terms and canonical issue before work. A matching alias identifies the request, not freshness or proof of origin.',limits:['review is not a claim','one lookup may represent several offers','keep every listing and budget separate','labels are advisory and limited to the first 12','source errors hold the batch','no payment or acceptance check']}
function split(url){
 requireValue(typeof url==='string'&&url.length<=210&&!/[^!-~]/.test(url))
 const m=/^https:\/\/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([a-zA-Z0-9_.-]{1,100})\/issues\/([1-9]\d{0,8})$/.exec(url)
 requireValue(m&&m[2]!=='.'&&m[2]!=='..')
 return {repository:m[1].toLowerCase()+'/'+m[2].toLowerCase(),number:Number(m[3])}
}
function compile(urls){
 requireValue(Array.isArray(urls)&&urls.length>=1&&urls.length<=graph.limit)
 const parsed=urls.map(split),id=digest(JSON.stringify(parsed)).slice(0,24),buckets=new Map()
 const rows=parsed.map(x=>{
  const key=x.repository
  if(!buckets.has(key))buckets.set(key,{bucket:'r'+buckets.size+'_'+id,issues:new Set()})
  const group=buckets.get(key);group.issues.add(x.number)
  return {...x,bucket:group.bucket}
 })
 const nodes=[]
 for(const [name,group] of buckets){
  const [o,n]=name.split('/')
  const children=[...group.issues].map(num=>'i'+num+':issueOrPullRequest(number:'+num+'){__typename ... on Issue{number state url locked assignees(first:1){totalCount} labels(first:12){totalCount nodes{name}}} ... on PullRequest{number url}}')
  nodes.push(group.bucket+':repository(owner:'+JSON.stringify(o)+',name:'+JSON.stringify(n)+'){nameWithOwner isArchived isDisabled isPrivate '+children.join(' ')+'}')
 }
 const query='query WtnWorkBatch { '+nodes.join(' ')+' rateLimit{cost} }'
 return {query,rows,id,count:buckets.size}
}
export function request(urls){return {query:compile(urls).query}}
const natural=n=>Number.isSafeInteger(n)&&n>=0
export function review({urls,response}){
 const {rows,id,count}=compile(urls)
 const hold=why=>({...safe,id,decision:'hold',reason:why,input:urls.length,results:[]})
 if(!dict(response)||!dict(response.data)||(response.errors!==undefined&&(!Array.isArray(response.errors)||response.errors.length)))return hold('source_error')
 if(rows.some(row=>!Object.hasOwn(response.data,row.bucket)))return hold('request_mismatch')
 const seen=new Map(),results=[]
 for(const [i,row]of rows.entries()){
  const p=response.data[row.bucket],x=p?.['i'+row.number]
  if(p?.isPrivate!==false||!dict(x)||typeof p.nameWithOwner!=='string'||!['Issue','PullRequest'].includes(x.__typename)||x.number!==row.number)return hold('unverified')
  const pr=x.__typename==='PullRequest'
  const canonical='https://github.com/'+p.nameWithOwner+(pr?'/pull/':'/issues/')+x.number
  if(x.url!==canonical||(!pr&&!['OPEN','CLOSED'].includes(x.state)))return hold('source_changed')
  const issue={html_url:canonical,number:x.number,state:pr?'open':x.state.toLowerCase(),...(pr?{pull_request:{}}:{})}
  const repo={full_name:p.nameWithOwner,private:p.isPrivate,disabled:p.isDisabled,archived:p.isArchived}
  const v=evaluate(urls[i],issue,repo,true)
  if(!v.code)return hold('incomplete')
  const flags=[]
  if(!pr&&x.state==='OPEN'){
   const names=x.labels?.nodes
   if(typeof x.locked!=='boolean'||!natural(x.assignees?.totalCount)||!Array.isArray(names)||!natural(x.labels?.totalCount)||names.length!==Math.min(12,x.labels.totalCount)||names.some(r=>typeof r?.name!=='string'))return hold('incomplete')
   if(x.locked)flags.push('locked')
   if(x.assignees.totalCount)flags.push('assigned')
   if(names.some(r=>rewardLabel(r.name)))flags.push('rewarded_label')
   if(x.labels.totalCount>names.length)flags.push('label_window')
  }
  const key=canonical.toLowerCase()
  if(!seen.has(key))seen.set(key,i)
  results.push({i,code:v.code,decision:v.decision,flags,first:seen.get(key),canonical})
 }
 const counts={}
 for(const r of results)counts[r.decision]=(counts[r.decision]||0)+1
 return {...safe,id,decision:'review_only',input:rows.length,repositories:count,unique_destinations:seen.size,counts,results}
}
export const example=['https://github.com/agent402-dev/agent402-toolkit/issues/3','https://github.com/bondprobe/bondprobe/issues/3']
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [op,...extra]=process.argv.slice(2);requireValue(graph.commands.includes(op)&&extra.length===0)
  let data
  if(op==='offer')data=interest
  else if(op==='graph'||op==='example')data=op==='graph'?graph:example
  else{
   const chunks=[];let size=0
   for await(const b of process.stdin){size+=b.length;requireValue(size<=524288);chunks.push(b)}
   const input=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)))
   data=op==='request'?request(input):review(input)
  }
  console.log(JSON.stringify(data))
  if(data.decision==='hold')process.exitCode=2
 }catch{console.log(JSON.stringify({...safe,decision:'hold',reason:'invalid_input',results:[]}));process.exitCode=2}
}
