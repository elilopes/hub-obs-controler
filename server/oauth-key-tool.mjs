#!/usr/bin/env node
import { readFile, writeFile, copyFile, mkdir, rename, chmod } from 'node:fs/promises';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { dirname } from 'node:path';

const [command, file] = process.argv.slice(2);
const path=file||process.env.OAUTH_STORE_PATH||'./data/oauth-sessions.enc';
const key=(name)=>{const v=process.env[name]||'';if(!/^[a-f0-9]{64}$/i.test(v))throw new Error(name+' deve conter 64 caracteres hex (32 bytes).');return Buffer.from(v,'hex');};
async function readEnvelope(){const e=JSON.parse(await readFile(path,'utf8'));if(e.version!==1)throw new Error('Envelope version unsupported');return e;}
function decrypt(e,k){const d=createDecipheriv('aes-256-gcm',k,Buffer.from(e.iv,'base64'));d.setAuthTag(Buffer.from(e.tag,'base64'));return Buffer.concat([d.update(Buffer.from(e.data,'base64')),d.final()]);}
function encrypt(data,k){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',k,iv),cipher=Buffer.concat([c.update(data),c.final()]);return JSON.stringify({version:1,iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),data:cipher.toString('base64')});}
async function atomicWrite(target,content){await mkdir(dirname(target),{recursive:true});const tmp=target+'.'+randomBytes(6).toString('hex')+'.tmp';await writeFile(tmp,content,{mode:0o600});await rename(tmp,target);}
if(command==='verify'){const e=await readEnvelope();decrypt(e,key('OAUTH_TOKEN_ENCRYPTION_KEY'));console.log('Arquivo criptografado íntegro e chave validada.');}
else if(command==='backup'){const e=await readEnvelope();decrypt(e,key('OAUTH_TOKEN_ENCRYPTION_KEY'));const dest=process.argv[4];if(!dest)throw new Error('Informe destino do backup.');if(dest===path)throw new Error('O destino do backup deve ser diferente do arquivo original.');await mkdir(dirname(dest),{recursive:true});await copyFile(path,dest);await chmod(dest,0o600);console.log('Backup criptografado copiado com permissões restritas; mantenha a chave em cofre separado.');}
else if(command==='rotate'){const e=await readEnvelope(),oldKey=key('OAUTH_TOKEN_ENCRYPTION_KEY'),newKey=key('OAUTH_TOKEN_ENCRYPTION_KEY_NEW');const plain=decrypt(e,oldKey);await atomicWrite(path,encrypt(plain,newKey));console.log('Arquivo recriptografado. Atualize OAUTH_TOKEN_ENCRYPTION_KEY no servidor para a nova chave e valide antes de remover a antiga.');}
else {console.log('Uso: node server/oauth-key-tool.mjs verify [arquivo]\n backup [arquivo] [destino]\n rotate [arquivo]\nVariáveis: OAUTH_TOKEN_ENCRYPTION_KEY; para rotate, OAUTH_TOKEN_ENCRYPTION_KEY_NEW');process.exitCode=1;}
