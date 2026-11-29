import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createCipheriv } from 'node:crypto';

const tool=fileURLToPath(new URL('../server/oauth-key-tool.mjs',import.meta.url));
const key=randomBytes(32).toString('hex');
async function run(args,env={}) {
 return await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[tool,...args],{env:{...process.env,OAUTH_TOKEN_ENCRYPTION_KEY:key,...env}});
  let stdout='',stderr='';child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');
  child.stdout.on('data',v=>stdout+=v);child.stderr.on('data',v=>stderr+=v);
  child.on('error',reject);child.on('close',code=>resolve({code,stdout,stderr}));
 });
}
test('encrypted OAuth store can be verified, backed up and rotated',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'hub-oauth-test-'));
 try {
  const source=join(dir,'sessions.enc'),backup=join(dir,'backup.enc'),iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);
  const encrypted=Buffer.concat([cipher.update('[]'),cipher.final()]);
  await writeFile(source,JSON.stringify({version:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:encrypted.toString('base64')}));
  const verified=await run(['verify',source]);assert.equal(verified.code,0,verified.stderr);
  const copied=await run(['backup',source,backup]);assert.equal(copied.code,0,copied.stderr);
  assert.equal(await readFile(source,'utf8'),await readFile(backup,'utf8'));
  assert.equal((await stat(backup)).mode&0o077,0);
  const nextKey=randomBytes(32).toString('hex');
  const rotated=await run(['rotate',source],{OAUTH_TOKEN_ENCRYPTION_KEY_NEW:nextKey});assert.equal(rotated.code,0,rotated.stderr);
  const valid=await run(['verify',source],{OAUTH_TOKEN_ENCRYPTION_KEY:nextKey});assert.equal(valid.code,0,valid.stderr);
  const old=await run(['verify',source]);assert.notEqual(old.code,0);
 } finally {await rm(dir,{recursive:true,force:true});}
});
test('OAuth key utility rejects malformed keys',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'hub-oauth-invalid-'));
 try {const result=await run(['verify',join(dir,'missing.enc')],{OAUTH_TOKEN_ENCRYPTION_KEY:'invalid'});assert.notEqual(result.code,0);}
 finally {await rm(dir,{recursive:true,force:true});}
});
