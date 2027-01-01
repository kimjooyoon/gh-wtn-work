// Keep this reviewed verifier outside the candidate. Content evidence never authorizes an update.
import {createHash} from 'node:crypto'
import {closeSync,constants,fstatSync,lstatSync,openSync,opendirSync,readSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

export const project = 'gh-wtn-work'
export const tag = 'v1.1.0'
export const commit = '0fcbf1706b154e6abab2f4f9b97063491f02c944'
export const release_id = 500256355
export const source = {
  '.github/FUNDING.yml':[109,"8705c634268a845a332231946b4c7de9077bc2af9335c12497c31de3e6d16715"],
  '.github/wtn-maintenance.json':[846,"c587244fb351dcca80354747a2eca9f1962e86829db3281190533662ed9a6faa"],
  'agent.json':[2826,"52ebfe1885ebd767600b3480541a2cd530b6ec8f698f47f1e5119b34a9582db8"],
  'gh-wtn-work':[4338,"e9d89570082b0598fc996b155954454db705aaa3bc4ab1c10149e392720c76ac"],
  'gh-wtn-work.test.mjs':[2866,"29c75857c7314a2127755d658d14c288a2e1c938cbf6eaa6e2615e607d2a9331"],
  'wtn.work.batch.json':[5412,"d8172e4ea595c8e06672517bf882bc20bf3e64d12802be84f65fb8e57fab8f8a"],
  'wtn.work.batch.mjs':[7871,"5ceb0a40350f25b1dd3b1ba9e8468f5e5cc9dc5c1795d21b71a4d87f25ee6960"],
  'wtn.work.batch.test.mjs':[3097,"9d0fad599663c0dd491eee90e84c11e04b85dcfa226810996360bde899f76c63"],
  'wtn.work.mjs':[4620,"dcaffe422cfc81647e37f6c2ca15613b5a43f424cbd37fdf1b4b47b9c9fabdf1"]
}
export const release = {
  'trace.json':[1153,"3471f9d9ab78dd947a5964f0409c90b5d4f19dd33de05dbe079d3ca0d5315715"],
  'wtn-trace.mjs':[4644,"b50bab3069abedd56c3435be6ca1a972fe24a2b5e273ed30c4d53b71c7fe2b29"],
  'wtn-trace.test.mjs':[2935,"3eae5cc0a52a8d1fb86748aced3cdd2d3a505bb5f7ddf00a81e3ae6f9f7a75aa"]
}
const sets = {source, release}

// A future update needs an independently provisioned issuer. No suite is authorized here.
export const updatePolicy = Object.freeze({"v":1,"signature":"ML-DSA-87","oid":"2.16.840.1.101.3.4.3.19","trusted_issuer":null,"allow_fallback":false})
const noActions = {
  update_policy:updatePolicy,
  authority:[], pq_authorized:false, update:false, install:false, run:false, retry:false,
  automatic_update:false, sign:false, pay:false
}
function check(ok) {
  if (!ok) throw Error('mismatch')
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex')

function member(file, [size, hash], executable) {
  const meta = lstatSync(file)
  check(meta.isFile() && meta.size === size)
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = fstatSync(fd)
    check(stat.isFile() && stat.size === size && stat.dev === meta.dev && stat.ino === meta.ino)
    if (executable) check((stat.mode & 0o111) !== 0)
    const bytes = Buffer.alloc(size + 1)
    let used = 0
    while (used < bytes.length) {
      const count = readSync(fd, bytes, used, bytes.length - used)
      if (!count) break
      used += count
    }
    check(used === size && digest(bytes.subarray(0, size)) === hash)
  } finally {
    closeSync(fd)
  }
}

// Traverse only the closed set of reviewed paths. Never use a downloaded checksum list as a root.
function directory(root, files, checkout = false) {
  check(lstatSync(root).isDirectory())
  const names = new Set(Object.keys(files).map(file => file.split('/')[0]))
  const dir = opendirSync(root)
  try {
    for (let item; (item = dir.readSync());) {
      if (checkout && item.name === '.git' && (item.isDirectory() || item.isFile())) continue
      check(names.delete(item.name))
      const path = join(root, item.name)
      if (Object.hasOwn(files, item.name)) {
        member(path, files[item.name], item.name === project)
      } else {
        const children = Object.entries(files)
          .filter(([name]) => name.startsWith(item.name + '/'))
          .map(([name, pin]) => [name.slice(item.name.length + 1), pin])
        directory(path, Object.fromEntries(children))
      }
    }
    check(names.size === 0)
  } finally {
    dir.closeSync()
  }
}

function inspect(args) {
  const [scope, root] = args
  if (args.length === 2 && Object.hasOwn(sets, scope)) {
    directory(root, sets[scope], scope === 'source')
    return Object.keys(sets[scope])
  }
  throw Error('command')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const envelope = {v:1, project, tag, commit, release_id, ...noActions}
  try {
    const files = inspect(args)
    console.log(JSON.stringify({...envelope, decision:'review_only', scope:args[0], files, content_matched:true}))
  } catch {
    const reason = ['update','upgrade','install'].includes(args[0]) ? 'untrusted_update' : 'unverified'
    console.log(JSON.stringify({...envelope, decision:'hold', reason, content_matched:false}))
    process.exitCode = 2
  }
}
