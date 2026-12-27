#!/usr/bin/env node
import {request} from 'node:https'
import {realpathSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const api='https://api.github.com'
const limits={v:1,start:false,claim:false,pay:false,payment_verified:false,eligibility:null}
const deny=reason=>({...limits,code:0,decision:'hold',reason})
export const graph={...limits,id:'wtn.work.1',interface:[['graph'],['read','public_github_issue_url']],api:['inspect','evaluate'],commands:{0:'hold',1:'skip_closed',2:'skip_archived',3:'skip_pull_request',4:'review_terms',5:'skip_disabled'},scope:'public_github_issue_status_only',requests:{verb:'GET',host:'api.github.com',max:3,bytes_per_response:524288,auth:false,shared_ip_limit:true},inputs:'One public GitHub issue URL. No tokens or private links.',limits:['open_does_not_mean_available','no_funding_check','no_execution','check_terms_deadline_existing_claims_and_budget','recheck_before_work','renamed_or_transferred_items_may_need_review']}
function parse(s){
 if(typeof s!=='string'||s.length>205||/[^!-~]/.test(s))return null
 const m=/^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100})\/(issues|pull)\/([1-9]\d{0,8})$/.exec(s.replace(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\//,(_,x,y)=>'https://github.com/'+x.toLowerCase()+'/'+y.toLowerCase()+'/'))
 if(!m||m[2]==='.'||m[2]==='..')return null
 return {repo:m[1]+'/'+m[2],kind:m[3],number:Number(m[4])}
}
export function evaluate(url,issue,repo,redirect=false){
 const a=parse(url),b=parse(issue?.html_url)
 if(!a||a.kind!=='issues')return deny('invalid_url')
 if(!b||a.number!==b.number||b.number!==issue.number||!['open','closed'].includes(issue.state))return deny('incomplete')
 if(a.repo!==b.repo&&!redirect)return deny('source_changed')
 const make=code=>({...limits,code,decision:graph.commands[code],canonical:issue.html_url})
 if(issue.pull_request||b.kind==='pull')return make(3)
 if(issue.state==='closed')return make(1)
 if(typeof repo?.full_name!=='string'||repo.full_name.toLowerCase()!==b.repo||repo.private!==false||typeof repo.archived!=='boolean'||typeof repo.disabled!=='boolean')return deny('missing_repo')
 if(repo.disabled)return make(5)
 return make(repo.archived?2:4)
}
function load(path){
 return new Promise((ok,fail)=>{
  const req=request({hostname:'api.github.com',path,method:'GET',agent:false,minVersion:'TLSv1.3',rejectUnauthorized:true,headers:{'User-Agent':'wtn-work-check/1',accept:'application/vnd.github+json'},signal:AbortSignal.timeout(9000)},res=>{
   const status=res.statusCode
   if(!res.socket.authorized||status!==200||!res.headers['content-type']?.startsWith('application/json')){
    const location=status===301?res.headers.location:undefined
    res.destroy();ok({status,location});return
   }
   const parts=[];let size=0
   res.on('error',fail)
   res.on('data',part=>{size+=part.length;if(size>524288){res.destroy(Error('size'));return}parts.push(part)})
   res.on('end',()=>{
    try{if(!res.complete)throw Error('partial');ok({status,value:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)))})}catch{fail(Error('body'))}
   })
  })
  req.once('error',fail);req.end()
 })
}
export async function inspect(url,get=load){
 const a=parse(url)
 if(!a||a.kind!=='issues')return deny('invalid_url')
 let count=0
 const done=result=>({...result,at:new Date().toISOString(),requests:count})
 const fetch=path=>{count++;return get(path)}
 const unavailable=r=>done(deny([403,429].includes(r.status)?'access_or_rate_limit':'unverified'))
 try{
  let r=await fetch('/repos/'+a.repo+'/issues/'+a.number),redirect=false
  if(r.status===301){
   const m=typeof r.location==='string'&&/^https:\/\/api\.github\.com\/repositories\/([1-9]\d{0,15})\/issues\/([1-9]\d{0,8})$/.exec(r.location)
   if(!m||Number(m[2])!==a.number||m[0]!==r.location)return done(deny('unsupported_redirect'))
   redirect=true;r=await fetch(r.location.slice(api.length))
  }
  if(r.status!==200)return unavailable(r)
  const first=evaluate(url,r.value,null,redirect)
  if(first.reason!=='missing_repo')return done(first)
  const b=parse(r.value.html_url)
  const repo=await fetch('/repos/'+b.repo)
  if(repo.status!==200)return unavailable(repo)
  return done(evaluate(url,r.value,repo.value,redirect))
 }catch{return done(deny('unavailable'))}
}
if(process.argv[1]&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
 const [cmd,url,...extra]=process.argv.slice(2)
 const result=cmd==='graph'&&url===undefined?graph:cmd==='read'&&url&&extra.length===0?await inspect(url):deny('usage')
 console.log(JSON.stringify(result))
 if(result.code===0)process.exitCode=2
}
