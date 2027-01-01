import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join} from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {commit, project, release, source, tag} from './consume.mjs'

const cli = fileURLToPath(new URL('./consume.mjs', import.meta.url))
const git = (...args) => execFileSync('git', ['--no-replace-objects', ...args], {
  cwd: new URL('../', import.meta.url), env:{PATH:process.env.PATH, GIT_NO_LAZY_FETCH:'1', GIT_ALLOW_PROTOCOL:''}
})
function temporary(t) {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), project + '-'))
  t.after(() => rmSync(dir, {recursive:true}))
  return dir
}
function call(args, allowed, input = '') {
  const reads = args.length === 2 ? ['--allow-fs-read=' + args[1]] : []
  const out = spawnSync(process.execPath, ['--permission', ...reads, cli, ...args], {
    input, encoding:'utf8', timeout:5000, env:{}
  })
  assert.equal(out.status, allowed ? 0 : 2, out.stderr + out.stdout)
  assert.equal(out.stderr, '')
  const reply = JSON.parse(out.stdout)
  assert.equal(reply.decision, allowed ? 'review_only' : 'hold')
  assert.equal(reply.content_matched, allowed)
  assert.deepEqual(reply.authority, [])
  assert.deepEqual(reply.update_policy,{"v":1,"signature":"ML-DSA-87","oid":"2.16.840.1.101.3.4.3.19","trusted_issuer":null,"allow_fallback":false})
  for (const flag of ['update','automatic_update','install','pq_authorized','run','retry','pay','sign']) {
    assert.equal(reply[flag], false)
  }
  return reply
}
function snapshot(dir) {
  assert.equal(String(git('rev-parse','refs/tags/' + tag + '^{commit}')).trim(), commit)
  const files = String(git('ls-tree','--name-only','-r',commit)).trim().split('\n')
  assert.deepEqual(files, Object.keys(source))
  for (const name of files) {
    const path = join(dir, name)
    mkdirSync(dirname(path), {recursive:true})
    writeFileSync(path, git('cat-file','blob',commit + ':' + name), {mode:name === project ? 0o700 : 0o600})
  }
}
test('match the exact tagged tree without invoking candidate code', t => {
  const dir = temporary(t)
  snapshot(dir)
  call(['source',dir], true)
  call(['release',dir], false)
  const extra = join(dir,'unlisted.mjs')
  writeFileSync(extra, '')
  call(['source',dir], false)
  unlinkSync(extra)
  const file = join(dir, project)
  const original = readFileSync(file)
  const changed = Buffer.from(original)
  changed[0] ^= 1
  writeFileSync(file, changed)
  call(['source',dir], false)
  writeFileSync(file, original)
  chmodSync(file, 0o600)
  call(['source',dir], false)
  unlinkSync(file)
  call(['source',dir], false)
  const outside = join(temporary(t),'copy')
  writeFileSync(outside, original, {mode:0o700})
  symlinkSync(outside, file)
  call(['source',dir], false)
})
test('reject substituted release files of the right lengths and all update requests', t => {
  const dir = temporary(t)
  for (const [name,[size]] of Object.entries(release)) writeFileSync(join(dir,name), Buffer.alloc(size))
  call(['release',dir], false)
  for (const action of ['update','upgrade','install']) {
    assert.equal(call([action,dir], false).reason,'untrusted_update')
  }
  for (const args of [[],['source'],['release',dir,'--update'],['constructor',dir],['latest',dir],['update','ML-DSA-87'],['update','ML-DSA-65'],['update','Ed25519']]) {
    call(args, false)
  }
})

test('current launcher holds updates before reading modules and rejects changed or linked code', t => {
  const dir = temporary(t)
  const local = path => readFileSync(new URL('../' + path,import.meta.url))
  const graph = JSON.parse(local('agent.json'))
  const files = [project,'wtn.work.mjs','wtn.work.batch.mjs']
  const run = (mode,status) => {
    const out = spawnSync(process.execPath,
      ['--permission','--allow-fs-read=' + dir,join(dir,project),mode],
      {input:'{}',env:{},timeout:5000,encoding:'utf8'})
    assert.equal(out.status,status,out.stdout + out.stderr)
    assert.equal(out.stderr,'')
    return JSON.parse(out.stdout)
  }
  writeFileSync(join(dir,project),local(project))
  for (const mode of ['update','upgrade','install']) {
    const denied = run(mode,2)
    assert.equal(denied.decision,'hold')
    assert.equal(denied.reason,'untrusted_update')
    assert.equal(denied.pq_authorized,false)
    assert.equal(denied.update,false)
  }
  for (const file of files.slice(1)) writeFileSync(join(dir,file),local(file))
  const settings = run('graph',0).distribution
  assert.deepEqual(settings,graph.distribution)
  assert.deepEqual(settings.release_files,Object.keys(release))
  assert.equal(settings.automatic_update,false)
  assert.equal(settings.automatic_install,false)
  assert.equal(settings.commit,commit)
  assert.deepEqual(settings.update_policy,call(['update'],false).update_policy)
  assert.equal(run('example',0).length,2)
  for (const name of files.filter(f => f.endsWith('.mjs'))) {
    const file = join(dir,name)
    const original = local(name)
    const changed = Buffer.from(original)
    changed[0] ^= 1
    writeFileSync(file,changed)
    assert.equal(run('graph',2).decision,'hold')
    unlinkSync(file)
    const other = join(dir,'linked.mjs')
    writeFileSync(other,original)
    symlinkSync(other,file)
    assert.equal(run('graph',2).decision,'hold')
    unlinkSync(file)
    writeFileSync(file,original)
  }
})
test('the local checksum list covers the verifier and launcher', () => {
  const read = path => readFileSync(new URL('../' + path,import.meta.url))
  const pins = JSON.parse(read('agent.json')).integrity
  for (const path of [project,'verify/consume.mjs','verify/consume.test.mjs']) assert.ok(pins[path])
  for (const [path,expected] of Object.entries(pins)) {
    assert.equal(createHash('sha256').update(read(path)).digest('hex'),expected,path)
  }
})
