import { spawn, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { readFileSync, statSync } from 'node:fs';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createE2ERunId, e2eHostDeadlineCommand, type E2EHostExitRecord } from '../index.js';
type Identity = { pid: number; group: number; uid: number; start: string; state: string };
function identity(pid: number): Identity | undefined {
  if (process.platform !== 'linux' || !Number.isSafeInteger(pid) || pid <= 1) return;
  try {
    const root='/proc/'+pid, f=readFileSync(root+'/stat','utf8').split(') ').slice(1).join(') ').trim().split(/\s+/);
    return {pid,group:Number(f[2]),uid:statSync(root).uid,start:f[19],state:f[0]};
  } catch { return; }
}
function same(x: Identity) { const n=identity(x.pid); return !!n&&n.uid===x.uid&&n.group===x.group&&n.start===x.start&&n.state!=='Z'; }
const owned: Array<{child:ChildProcess;closed:Promise<{code:number|null;signal:NodeJS.Signals|null}>;identities:Identity[]}>=[];
async function bounded<T>(promise:Promise<T>) {
  let timer:ReturnType<typeof setTimeout>|undefined;
  try { return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Owned fixture cleanup deadline')),3000);})]); }
  finally { if(timer)clearTimeout(timer); }
}
afterEach(async()=>{
  let recovered=false;
  for(const h of owned.splice(0)){
    if(h.child.exitCode===null&&h.child.signalCode===null)h.child.kill('SIGTERM');
    try{await bounded(h.closed);}catch{
      recovered=true;
      for(const x of h.identities)if(same(x))try{process.kill(-x.group,'SIGKILL');}catch(e){if((e as NodeJS.ErrnoException).code!=='ESRCH')throw e;}
      if(h.child.exitCode===null&&h.child.signalCode===null)h.child.kill('SIGKILL');
      await bounded(h.closed);
    }
    expect(h.identities.some(same)).toBe(false);
  }
  expect(recovered).toBe(false);
});
function launch(body:string|undefined,graceMs=100){
  const run=createE2ERunId(),canary='synthetic-host-metadata-canary';
  const backend=body===undefined?['/not/an/e2e-executable']:[process.execPath,'-e',body+';setTimeout(()=>process.exit(98),5000);console.log("host-child-ready="+process.pid);'];
  const cmd=e2eHostDeadlineCommand(backend,5000,graceMs);
  const child=spawn(cmd[0],cmd.slice(1),{detached:process.platform!=='win32',env:{PATH:process.env.PATH,AVIATION_E2E_RUN_ID:run,HOST_METADATA_CANARY:canary},stdio:['ignore','pipe','pipe']});
  const identities:Identity[]=[];let stdout='',stderr='';
  child.once('spawn',()=>{const x=identity(child.pid!);if(x)identities.push(x);});
  child.stdout!.on('data',b=>{
    stdout+=b;const p=/host-child-ready=(\d+)/.exec(stdout);
    if(p){const x=identity(Number(p[1]));if(x&&x.group===child.pid&&x.uid===process.getuid?.()&&!identities.some(y=>y.pid===x.pid&&y.start===x.start))identities.push(x);}
  });
  child.stderr!.on('data',b=>{stderr+=b;});
  const closed=new Promise<{code:number|null;signal:NodeJS.Signals|null}>(resolve=>child.once('close',(code,signal)=>resolve({code,signal})));
  owned.push({child,closed,identities});
  const ready=async()=>{
    for(let n=0;n<150;n++){
      if(stdout.includes('host-child-ready='))return;
      if(child.exitCode!==null||child.signalCode!==null)throw Error('Owned foreground exited before readiness');
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    throw Error('Owned foreground readiness deadline');
  };
  const record=()=>{
    const values=stderr.split('\n').flatMap(s=>{try{return[JSON.parse(s)];}catch{return[];}}).filter(x=>x.schema==='aviation/e2e-host-exit@1');
    expect(values).toHaveLength(1);expect(stderr).not.toContain(canary);
    expect(Object.keys(values[0]).sort()).toEqual(['schema','pid','child','childExitObserved','stopRequestedBeforeExit','expired','graceExpired','escalationRequested','spawnFailed','acceptedSoftStop','exitCode','is_test_data','test_run_id'].sort());
    expect(values[0].pid).toBe(child.pid);
    expect(values[0]).toMatchObject({is_test_data:true,test_run_id:run});
    expect(values[0]).not.toHaveProperty('command');expect(values[0]).not.toHaveProperty('environment');
    return values[0] as E2EHostExitRecord;
  };
  return{child,closed,ready,record};
}
describe.skipIf(process.platform==='win32')('host foreground outcome composition',()=>{
  it('recognizes requested default SIGTERM while retaining the actual signal',async()=>{
    const h=launch('');await h.ready();h.child.kill('SIGTERM');expect((await h.closed).code).toBe(0);
    expect(h.record()).toMatchObject({child:{code:null,signal:'SIGTERM'},childExitObserved:true,stopRequestedBeforeExit:true,acceptedSoftStop:true,expired:false,graceExpired:false,escalationRequested:false,exitCode:0});
  });
  it('recognizes requested exit143 while retaining the actual code',async()=>{
    const h=launch("process.on('SIGTERM',()=>process.exit(143))");await h.ready();h.child.kill('SIGTERM');expect((await h.closed).code).toBe(0);
    expect(h.record()).toMatchObject({child:{code:143,signal:null},stopRequestedBeforeExit:true,acceptedSoftStop:true,expired:false,exitCode:0});
  });
  it('preserves an unexpected failure during stop',async()=>{
    const h=launch("process.on('SIGTERM',()=>process.exit(9))");await h.ready();h.child.kill('SIGTERM');expect((await h.closed).code).toBe(9);
    expect(h.record()).toMatchObject({child:{code:9,signal:null},acceptedSoftStop:false,expired:false,exitCode:9});
  });
  it('does not normalize spontaneous SIGTERM',async()=>{
    const h=launch("setTimeout(()=>process.kill(process.pid,'SIGTERM'),50)");expect((await h.closed).code).toBe(125);
    expect(h.record()).toMatchObject({child:{code:null,signal:'SIGTERM'},stopRequestedBeforeExit:false,acceptedSoftStop:false,expired:false});
  });
  it('reports owned escalation as failure rather than an ordinary stop',async()=>{
    const h=launch("process.on('SIGTERM',()=>{})");await h.ready();h.child.kill('SIGTERM');expect((await h.closed).code).toBe(125);
    expect(h.record()).toMatchObject({child:{code:null,signal:'SIGKILL'},escalationRequested:true,acceptedSoftStop:false,graceExpired:true,expired:false});
  });
  it('keeps spawn failure distinct from an observed child exit',async()=>{
    const h=launch(undefined);expect((await h.closed).code).toBe(125);
    expect(h.record()).toMatchObject({child:null,childExitObserved:false,spawnFailed:true,acceptedSoftStop:false,exitCode:125});
  });
});
// Trusted SDK script in a controlled VM: deterministic faults, no sandbox claim.
function model(expiresAtMs?:number){
  const cmd=e2eHostDeadlineCommand(['synthetic-not-executed'],1000,100,expiresAtMs);
  const child=Object.assign(new EventEmitter(),{pid:12345,exitCode:null as number|null,signalCode:null as NodeJS.Signals|null,kill:vi.fn(()=>true)});
  const signals=new EventEmitter(),records:E2EHostExitRecord[]=[],timers:Array<{callback:()=>void;delay:number;cancelled:boolean}>=[];
  let mono=0,wall=Date.now();
  const actor={argv:['node',cmd[3]],env:{AVIATION_E2E_RUN_ID:createE2ERunId()},pid:54321,platform:process.platform,exitCode:undefined as number|undefined,
    on:signals.on.bind(signals),removeListener:signals.removeListener.bind(signals),
    stderr:{write:(s:string)=>{records.push(JSON.parse(s));return true;}},
    exit:(code:number)=>{actor.exitCode=code;throw Error('Controlled early exit');}};
  vm.runInNewContext(cmd[2],{process:actor,require:(name:string)=>{expect(name).toBe('node:child_process');return{spawn:()=>child};},
    performance:{now:()=>mono},Date:{now:()=>wall},
    setTimeout:(callback:()=>void,delay:number)=>{const t={callback,delay,cancelled:false};timers.push(t);return t;},
    clearTimeout:(t?:{cancelled:boolean})=>{if(t)t.cancelled=true;}});
  return{child,actor,signals,records,timers,
    exit:(code:number|null,signal:NodeJS.Signals|null=null)=>{child.exitCode=code;child.signalCode=signal;child.emit('exit',code,signal);},
    close:(code:number|null,signal:NodeJS.Signals|null=null)=>child.emit('close',code,signal),
    clock:(time:number,wallTime=wall)=>{mono=time;wall=wallTime;}};
}
describe('host foreground deterministic race controls',()=>{
  it('refuses a late exit before timer dispatch',()=>{
    const f=model();f.clock(1001);f.exit(0);f.close(0);expect(f.actor.exitCode).toBe(124);
    expect(f.records[0]).toMatchObject({child:{code:0,signal:null},expired:true,acceptedSoftStop:false});
  });
  it('does not extend an absolute lease when the wall clock advances',()=>{
    const until=Date.now()+500,f=model(until);f.clock(1,until+1);f.exit(0);f.close(0);
    expect(f.actor.exitCode).toBe(124);expect(f.records[0].expired).toBe(true);
  });
  it('refuses overdue termination before the escalation timer dispatches',()=>{
    const f=model();f.signals.emit('SIGTERM');f.clock(101);f.exit(0);f.close(0);
    expect(f.actor.exitCode).toBe(125);expect(f.records[0]).toMatchObject({graceExpired:true,escalationRequested:false,acceptedSoftStop:false});
  });
  it('does not retrofit a failure observed before a late stop',()=>{
    const f=model();f.exit(143);f.signals.emit('SIGTERM');f.close(143);
    expect(f.actor.exitCode).toBe(143);expect(f.records[0]).toMatchObject({stopRequestedBeforeExit:false,acceptedSoftStop:false,child:{code:143,signal:null}});
  });
  it('retires escalation at actual exit rather than delayed close',()=>{
    const f=model();f.signals.emit('SIGTERM');const queued=f.timers.find(t=>t.delay<=100)!;
    f.clock(10);f.exit(0);f.clock(200);queued.callback();f.close(0);
    expect(f.actor.exitCode).toBe(0);expect(f.child.kill.mock.calls).toEqual([['SIGTERM']]);
    expect(f.records[0]).toMatchObject({escalationRequested:false,graceExpired:false});
    expect(f.signals.listenerCount('SIGTERM')).toBe(0);expect(f.signals.listenerCount('SIGINT')).toBe(0);
  });
});
