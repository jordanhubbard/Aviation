'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A='012345abcdef-0',B='fedcba543210-12';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
class Element {
 constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.attrs={};this.value='';this.style={};this.classes=new Set();this.classList={toggle:(s,v)=>v?this.classes.add(s):this.classes.delete(s),add:s=>this.classes.add(s),remove:s=>this.classes.delete(s)};}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=[...items];}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='value')this.value=String(v);}
 addEventListener(k,f){(this.listeners[k]??=[]).push(f);}
 querySelectorAll(){return[];}
 get textContent(){return this.children.map(x=>x instanceof Element?x.textContent:String(x)).join('');}
 set textContent(s){this.children=[String(s)];}
 get innerText(){return this.textContent;}
}
async function fixture({hash='',capability,respond}={}){
 const view=new Element('main'),nav=new Element('nav'),help=new Element('button'),buttons=['flights','summary','performance'].map(v=>{const b=new Element('button');b.dataset={view:v};return b;});const listeners={},requests=[],replacements=[];
 const location={hash},history={state:{retained:'browser-state'},replaceState:(state,title,url)=>{assert.equal(state,history.state);replacements.push(url);location.hash=url;}};
 const document={getElementById:id=>({view,nav,'help-btn':help}[id]),querySelectorAll:()=>buttons,createElement:tag=>new Element(tag),createTextNode:s=>String(s)};
 const window={AviationExplain:{registerContext(){}},addEventListener:(name,fn)=>{(listeners[name]??=[]).push(fn);}};
 const context={document,window,location,history,Node:Element,console,URLSearchParams,FormData,localStorage:{getItem:()=>'',setItem(){}},setTimeout,clearTimeout,confirm:()=>false};
 context.fetch=async(url,opts)=>{requests.push({url,method:opts?.method??'GET'});if(url==='/api/capabilities'&&capability)return capability.promise;const custom=respond?.(url,opts);if(custom!==undefined)return custom;
 const body=url==='/api/capabilities'?{llm:false}:url==='/api/flights'?{flights:[]}:url==='/api/aircraft'?{aircraft:[]}:url.startsWith('/api/summary')?{flights:0}:null;
 return{ok:body!==null,status:body===null?404:200,json:async()=>body??{error:'Fixture detail unavailable'}};};
 const file=process.env.AVIATION_NAV_SOURCE||path.join(__dirname,'../static/app.js'),source=fs.readFileSync(file,'utf8');
 const sandbox=vm.createContext(context);
 const module=new vm.SourceTextModule(source+'\nglobalThis.fixtureAccess={state,go};',{context:sandbox,identifier:'actual-analyzer-app.js'});
 await module.link(name=>{
  let values;
  if(name==='./help.js')values={openHelp(){}};
  else if(name==='/api/explain/widget.js')values={};
  else if(name==='./charts.js')values={PHASES:[],lineChart(){},trackMap(){},patternPlot(){},legendFor(){},phaseColor(){}};
  else throw Error('unmodeled dependency');
  return new vm.SyntheticModule(Object.keys(values),function(){for(const [k,v]of Object.entries(values))this.setExport(k,v);},{context:sandbox});
 });
 await module.evaluate({timeout:1000});
 return{...context.fixtureAccess,view,buttons,requests,replacements,location,click:async view=>{for(const fn of nav.listeners.click??[])fn({target:{closest:()=>buttons.find(b=>b.dataset.view===view)}});await flush();},emit:async hash=>{location.hash=hash;for(const f of listeners.hashchange??[])f({});await flush();}};
}
test('651 preceding: history returns from detail to every top-level view',async()=>{for(const route of ['flights','summary','performance']){const f=await fixture();await flush();f.go('detail',A);await flush();await f.emit('#/'+route);assert.equal(f.state.view,route);assert.equal(f.state.flightId,null);assert.equal(f.buttons.find(b=>b.dataset.view===route).classes.has('active'),true);assert(f.requests.every(r=>r.method==='GET'));}});
test('651 preceding: changing flight by history clears the prior altitude',async()=>{const f=await fixture();await flush();f.go('detail',A);await flush();f.state.targetAgl=1250;await f.emit('#/flight/'+B);assert.equal(f.state.flightId,B);assert.equal(f.state.targetAgl,null);assert(f.requests.some(r=>r.url==='/api/flights/'+B));assert(!f.requests.some(r=>r.url.includes(B+'?')));});
for(const route of ['flights','summary','performance','flight/'+A])test('initial route '+route,async()=>{const f=await fixture({hash:'#/'+route});await flush();assert.equal(f.state.view,route.startsWith('flight/')?'detail':route);assert.equal(f.state.flightId,route.startsWith('flight/')?A:null);});
for(const hash of ['', '#/unknown','#/flight/nope','#/flight/'+A+'/extra','#/summary?x=1','#/flight/'+'a'.repeat(200),'#/summary\n','#/%73ummary'])test('malformed/empty hash recovers '+JSON.stringify(hash),async()=>{const f=await fixture({hash});await flush();assert.equal(f.state.view,'flights');assert.equal(f.state.flightId,null);assert.equal(f.location.hash,'#/flights');assert.deepEqual(f.replacements,['#/flights']);});
test('duplicate own hash events retain target and editable content without a request',async()=>{const f=await fixture();await flush();f.go('detail',A);await flush();f.state.targetAgl=1400;const draft=new Element('textarea');draft.value='unsaved fixture';f.view.append(draft);const n=f.requests.length;await f.emit('#/flight/'+A);assert.equal(f.state.targetAgl,1400);assert.equal(f.requests.length,n);assert(f.view.children.includes(draft));assert.equal(draft.value,'unsaved fixture');});
test('same explicit route does not repaint, while leaving detail clears its target',async()=>{const f=await fixture();await flush();f.go('detail',A);await flush();f.state.targetAgl=1000;const n=f.requests.length;f.go('detail',A);await flush();assert.equal(f.requests.length,n);assert.equal(f.state.targetAgl,1000);f.go('summary');await flush();assert.equal(f.state.targetAgl,null);});
test('late capability bootstrap does not repaint a user-selected route',async()=>{const cap=deferred(),f=await fixture({capability:cap});f.go('performance');await flush();const draft=new Element('textarea');draft.value='keep';f.view.append(draft);const n=f.requests.length;cap.resolve({ok:true,json:async()=>({llm:true})});await flush();assert.equal(f.state.view,'performance');assert(f.view.children.includes(draft));assert.equal(f.requests.length,n);assert.equal(f.state.caps.llm,true);});
for(const reject of [false,true])test('late list '+(reject?'error':'body')+' cannot overwrite newer history view',async()=>{const body=deferred();let delay=true;const f=await fixture({respond:url=>url==='/api/flights'&&delay?{ok:true,json:()=>body.promise}:undefined});await flush();delay=false;await f.emit('#/performance');assert(f.view.textContent.includes('Upload flights first.'));if(reject)body.reject(Error('OLD_LIST_ERROR'));else body.resolve({flights:[]});await flush();assert(f.view.textContent.includes('Upload flights first.'));assert(!f.view.textContent.includes('OLD_LIST_ERROR'));assert.equal(f.state.view,'performance');assert(f.requests.every(r=>r.method==='GET'));});
test('route changes preserve independent summary/performance selections',async()=>{const f=await fixture();await flush();f.state.sumTail='N111';f.state.perfTail='N222';f.go('detail',A);await flush();await f.emit('#/flights');assert.equal(f.state.sumTail,'N111');assert.equal(f.state.perfTail,'N222');});
for(const kind of ['summary','performance'])test('651 stale '+kind+' fleet response cannot reset independent selection',async()=>{const body=deferred();let delay=false;const f=await fixture({respond:url=>url==='/api/aircraft'&&delay?{ok:true,json:()=>body.promise}:undefined});await flush();delay=true;f.go(kind);await flush();f.go('detail',A);await flush();const key=kind==='summary'?'sumTail':'perfTail';f.state[key]='NNEW';body.resolve({aircraft:kind==='summary'?[]:[{tail:'NOLD',flights:1}]});await flush();assert.equal(f.state[key],'NNEW');assert.equal(f.state.flightId,A);assert(!f.requests.some(r=>r.url.includes('aircraft=NOLD')));});

test('navigation buttons use the actual listener and queued hash events do not repaint',async()=>{const f=await fixture();await flush();await f.click('summary');assert.equal(f.location.hash,'#/summary');assert.equal(f.state.view,'summary');const draft=new Element('textarea');draft.value='retained';f.view.append(draft);const n=f.requests.length;await f.emit(f.location.hash);assert.equal(f.requests.length,n);assert(f.view.children.includes(draft));await f.click('performance');assert.equal(f.location.hash,'#/performance');assert.equal(f.state.view,'performance');});
test('late capability failure leaves the selected view intact',async()=>{const cap=deferred(),f=await fixture({capability:cap});await f.click('performance');const draft=new Element('textarea');f.view.append(draft);cap.reject(Error('CAPABILITY_FIXTURE_FAILURE'));await flush();assert.equal(f.state.view,'performance');assert(f.view.children.includes(draft));assert.equal(f.state.caps.llm,false);});
