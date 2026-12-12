import {spawn,execFileSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'peritumia-e2e-'));
if(existsSync('.data/euro-office.json')) {
 const config=JSON.parse(readFileSync('.data/euro-office.json','utf8'));
 const callback=new URL(config.callbackBase); callback.port='3411';config.callbackBase=callback.origin;
 writeFileSync(join(dir,'euro-office.json'),JSON.stringify(config),{mode:0o600});
}
if (process.env.PERITUMIA_TEST_LEGI === '1') {
  const fixture = 'tests/fixtures/legi';
  const previous = join(dir, 'precedent-corpus-fictif');
  cpSync(fixture, previous, { recursive: true });
  const article = join(previous, 'article', 'LEGIARTI000000000002.xml');
  writeFileSync(article, readFileSync(article, 'utf8').replace('Deuxième paragraphe conservé.', 'Ancienne règle fictive.'));
  for (const [root, date] of [[previous, '2025-01-15'], [fixture, '2025-07-13']]) {
    execFileSync(process.execPath, ['--import', 'tsx', 'server/legi-import.ts'], {
      env: { ...process.env, LEGI_ROOT: root, LEGI_EXPORT_DATE: date, LEGI_INDEX_PATH: join(dir, 'legi.sqlite') },
      stdio: 'inherit',
    });
  }
}
const env={...process.env,PERITUMIA_TEST_STORAGE:"1",DATA_DIR:dir,PORT:'3411',WEB_PORT:'5175',PERITUMIA_API_URL:'http://127.0.0.1:3411'};
const api=spawn(process.execPath,['--import','tsx','--import','./tests/helpers/mock-judilibre.ts','--import','./tests/helpers/mock-companies.ts','server/index.ts'],{env,stdio:'inherit'});
const web=spawn(process.execPath,['node_modules/vite/bin/vite.js','--mode','test','--host','127.0.0.1','--port','5175'],{env,stdio:'inherit'});
let stopping=false;
function stop(){if(stopping)return;stopping=true;api.kill();web.kill();Promise.all([api,web].map(p=>new Promise(r=>p.exitCode!==null?r():p.once('exit',r)))).then(()=>{rmSync(dir,{recursive:true,force:true});process.exit();});}
process.on('SIGTERM',stop);process.on('SIGINT',stop);api.on('exit',stop);web.on('exit',stop);
