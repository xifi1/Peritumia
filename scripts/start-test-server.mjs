import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'peritumia-e2e-'));
if(existsSync('.data/euro-office.json')) {
 const config=JSON.parse(readFileSync('.data/euro-office.json','utf8'));
 const callback=new URL(config.callbackBase); callback.port='3411';config.callbackBase=callback.origin;
 writeFileSync(join(dir,'euro-office.json'),JSON.stringify(config),{mode:0o600});
}
if(process.env.PERITUMIA_TEST_LEGI==='1') execFileSync(process.execPath,['--import','tsx','server/legi-import.ts'],{env:{...process.env,LEGI_ROOT:'tests/fixtures/legi',LEGI_INDEX_PATH:join(dir,'legi.sqlite')},stdio:'inherit'});
const env={...process.env,DATA_DIR:dir,PORT:'3411',WEB_PORT:'5175',PERITUMIA_API_URL:'http://127.0.0.1:3411'};
const api=spawn(process.execPath,['--import','tsx','server/index.ts'],{env,stdio:'inherit'});
const web=spawn(process.execPath,['node_modules/vite/bin/vite.js','--mode','test','--host','127.0.0.1','--port','5175'],{env,stdio:'inherit'});
let stopping=false;
function stop(){if(stopping)return;stopping=true;api.kill();web.kill();Promise.all([api,web].map(p=>new Promise(r=>p.exitCode!==null?r():p.once('exit',r)))).then(()=>{rmSync(dir,{recursive:true,force:true});process.exit();});}
process.on('SIGTERM',stop);process.on('SIGINT',stop);api.on('exit',stop);web.on('exit',stop);
