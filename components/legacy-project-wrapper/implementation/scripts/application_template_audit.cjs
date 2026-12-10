'use strict';
// Source candidates only. No template rendering, resource loading or target evaluation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {TextDecoder}=require('node:util');
const AST_KINDS=new Set('Template Output Extends For If Macro CallBlock FilterBlock With Block Include Import FromImport ExprStmt Assign AssignBlock Name NSRef Const TemplateData Tuple List Dict Pair Keyword CondExpr Filter Test Call Getitem Getattr Slice Concat Compare Operand Mul Div FloorDiv Add Sub Mod Pow And Or Not Neg Pos EnvironmentAttribute ExtensionAttribute ImportedName InternalName MarkSafe MarkSafeIfAutoescape ContextReference DerivedContextReference Continue Break Scope OverlayScope EvalContextModifier ScopedEvalContextModifier'.split(' '));
const FORM_KINDS=new Set('Call Filter Test Macro CallBlock Block If For Assign AssignBlock FilterBlock With Scope EvalContextModifier ScopedEvalContextModifier Extends Include Import FromImport Output'.split(' '));
const COUNT_FIELDS=['templateForms','literalFragments','outputExpressions','stringConstants','unresolvedReferences','literalScripts','literalScriptBodies','literalHandlers','literalHandlerBodies','externalScriptCandidates','unparsedCandidates','unclassifiedFragments'];
module.exports=function({need,fields,parsePacket,readDirect,AuditError,MAX_FILE,ts,htmlParser,htmlParserVersion,functions,parse}){
 const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
 function classifyLiteral(text,origin={kind:'literal-fragment',ordinal:1,line:1,parentForm:null,outputSlot:null}){
  need(ts,'compiler_unavailable');
  need(htmlParser&&htmlParserVersion==='7.3.0','html_parser_unavailable');
  need(typeof text==='string'&&Buffer.byteLength(text)<=MAX_FILE,'input_bound');
  const scripts=[],handlers=[],external=[],unparsed=[];let errors=0,nodes=0,scriptTags=0,candidates=0,functionCount=0;
  const unknown=reason=>{need(++candidates<=1024,'input_bound');unparsed.push({reason});};
  const bodyFunctions=(body,handler)=>{
   try{const found=functions(parse(handler?'function __audit_handler(event){\n'+body+'\n}':body,'template-candidate.js',ts.ScriptKind.JS));const result=handler?found.slice(1):found;
    functionCount+=result.length;need(functionCount<=1024&&result.every(x=>Buffer.byteLength(x.name)<=256),'input_bound');return result;
   }catch(e){if(e instanceof AuditError)throw e;if(e instanceof RangeError||e?.message==='node bound')throw new AuditError('input_bound');return null;}
  };
  const tree=htmlParser.parseFragment(text,{scriptingEnabled:true,sourceCodeLocationInfo:true,onParseError(){need(++errors<=32,'input_bound');}});
  function visit(node,depth,inert,foreign){
   need(++nodes<=200000&&depth<=256,'input_bound');
   if(node.tagName){
    foreign=foreign||node.namespaceURI!=='http://www.w3.org/1999/xhtml';
    const attrs=Object.fromEntries((node.attrs||[]).map(x=>[x.name,x.value]));
    if(['base','iframe','object','embed','noscript'].includes(node.tagName)||Object.hasOwn(attrs,'srcdoc')||(node.tagName==='meta'&&(attrs['http-equiv']||'').trim().toLowerCase()==='refresh'))unknown('unmodeled-active-boundary');
    for(const attr of node.attrs||[]){
     if(attr.namespace||/^(?:javascript|vbscript):/i.test(attr.value.replace(/[\x00-\x20\x7f]/g,'')))unknown('unmodeled-attribute-boundary');
     if(/^on/i.test(attr.name)){
      const loc=node.sourceCodeLocation?.attrs?.[attr.name];
      if(foreign||!loc){unknown('handler-context-unavailable');continue;}
      const f=bodyFunctions(attr.value,true);if(f===null){unknown('handler-syntax-unavailable');continue;}
      need(++candidates<=1024,'input_bound');handlers.push({inert,start:loc.startOffset,end:loc.endOffset,functions:f});
     }
    }
    if(node.tagName==='script'){
     need(++scriptTags<=32,'input_bound');const loc=node.sourceCodeLocation;
     if(foreign||!loc?.startTag||!loc.endTag){unknown('script-boundary-unavailable');}
     else{
      const type=(attrs.type||'').trim().toLowerCase(),module=type==='module',body=(node.childNodes||[]).map(x=>x.value||'').join('');
      if(!['','module','text/javascript','application/javascript','text/ecmascript','application/ecmascript'].includes(type)||Object.hasOwn(attrs,'language'))unknown('script-type-unavailable');
      else if(Object.hasOwn(attrs,'src')){need(++candidates<=1024,'input_bound');external.push({module,inert,start:loc.startOffset,end:loc.endOffset});if(!attrs.src.trim()||body.trim())unknown('external-script-fallback-unclassified');}
      else{const f=bodyFunctions(body,false);if(f===null)unknown('script-syntax-unavailable');else{need(++candidates<=1024,'input_bound');scripts.push({module,inert,start:loc.startOffset,end:loc.endOffset,functions:f});}}
     }
    }
   }
   for(const child of node.childNodes||[])visit(child,depth+1,inert,foreign);
   if(node.content)visit(node.content,depth+1,true,foreign);
  }
  visit(tree,0,false,false);
  if(errors)unknown('html-fragment-context-unavailable');
  return{origin,textSHA256:sha(Buffer.from(text)),bytes:Buffer.byteLength(text),scripts,handlers,external,unparsed,parseErrors:errors,scriptTags,
   offsetUnit:'utf16-code-units-in-normalized-text',functionLocations:'relative-to-extracted-script-or-synthetic-handler',normalizedContextEstablished:false,executableCoverageEstablished:false,sourceExecuted:false,externalScriptsLoaded:false};
 }
 function analyzeTemplate(value){
  need(typeof value==='string'||Buffer.isBuffer(value),'template_unsupported');
  const raw=Buffer.isBuffer(value)?value:Buffer.from(value,'utf8');need(raw.length<=MAX_FILE,'input_bound');
  const home=process.env.AVIATION_AUDIT_TEMPLATE_HOME,python=process.env.AVIATION_AUDIT_PYTHON;
  let lock,lockSHA,pins;
  const artifacts=()=>lock.artifacts.map(x=>readDirect(home,x.file,1024*1024,true).sha256);
  try{
   need(typeof home==='string'&&path.isAbsolute(home)&&!home.includes('\0')&&fs.realpathSync(home)===home&&typeof python==='string'&&path.isAbsolute(python)&&!python.includes('\0'),'template_parser_unavailable');
   const input=readDirect(__dirname,'application_template_reader.lock.json',32768);lock=parsePacket(input.text);lockSHA=input.sha256;
   fields(lock,['schema','jinjaVersion','markupSafeVersion','artifacts']);need(lock.schema==='aviation/template-reader-artifacts@1'&&lock.jinjaVersion==='3.1.6'&&lock.markupSafeVersion==='3.0.4'&&Array.isArray(lock.artifacts)&&lock.artifacts.length===2,'template_parser_unavailable');
   for(const [i,item]of lock.artifacts.entries()){fields(item,['file','version','url','bytes','sha256']);need(item.file===['jinja.whl','markup.whl'][i]&&item.version===['3.1.6','3.0.4'][i]&&Number.isSafeInteger(item.bytes)&&item.bytes>0&&item.bytes<=1024*1024&&typeof item.sha256==='string'&&/^[a-f0-9]{64}$/.test(item.sha256),'template_parser_unavailable');}
   pins=artifacts();need(pins.every((h,i)=>h===lock.artifacts[i].sha256),'template_parser_unavailable');
  }catch{throw new AuditError('template_parser_unavailable');}
  const child=require('node:child_process').spawnSync(python,['-I','-S','-B',path.join(__dirname,'application_template_ast.py'),home],{input:JSON.stringify({sourceBase64:raw.toString('base64')}),encoding:'utf8',env:{PATH:process.env.PATH??'/usr/bin:/bin'},timeout:5000,killSignal:'SIGKILL',maxBuffer:1024*1024});
  try{need(artifacts().every((h,i)=>h===pins[i])&&readDirect(__dirname,'application_template_reader.lock.json',32768).sha256===lockSHA,'template_parser_unavailable');}catch{throw new AuditError('template_parser_unavailable');}
  need(!child.error&&child.signal===null&&child.stderr===''&&[0,1].includes(child.status),'template_parser_unavailable');
  let source;try{source=parsePacket(child.stdout);}catch{throw new AuditError('template_parser_unavailable');}
  const protocol=(v,names)=>{try{fields(v,names);}catch{throw new AuditError('template_parser_unavailable');}};
  if(child.status===1){protocol(source,['schema','status','reason']);need(source.schema==='aviation/jinja-ast@2'&&source.status==='refused'&&['syntax','bound','parser'].includes(source.reason),'template_parser_unavailable');throw new AuditError(source.reason==='bound'?'input_bound':source.reason==='syntax'?'template_unsupported':'template_parser_unavailable');}
  protocol(source,['schema','pythonParserVersion','jinjaParserVersion','markupSafeVersion','sourceSHA256','nodeCounts','templateForms','literalFragments','outputExpressions','stringConstants','references','literalTextNormalized','sourceColumnsEstablished','templateExecuted','contextLoaded','referencesResolved','generatedExecutableCoverageProved','executableFragmentsClassified']);
  const valid=c=>need(c,'template_parser_unavailable');
  valid(source.schema==='aviation/jinja-ast@2'&&source.pythonParserVersion==='3.15.2'&&source.jinjaParserVersion==='3.1.6'&&source.markupSafeVersion==='3.0.4'&&source.sourceSHA256===sha(raw)&&source.literalTextNormalized===true&&['sourceColumnsEstablished','templateExecuted','contextLoaded','referencesResolved','generatedExecutableCoverageProved','executableFragmentsClassified'].every(k=>source[k]===false));
  valid(source.nodeCounts&&typeof source.nodeCounts==='object'&&!Array.isArray(source.nodeCounts)&&Object.keys(source.nodeCounts).length<=AST_KINDS.size&&source.nodeCounts.Template===1);
  let total=0;for(const [kind,n]of Object.entries(source.nodeCounts)){valid(AST_KINDS.has(kind)&&Number.isSafeInteger(n)&&n>0);total+=n;}valid(total<=200000);
  for(const [key,max]of [['templateForms',4096],['literalFragments',4096],['outputExpressions',4096],['stringConstants',2048],['references',1024]])valid(Array.isArray(source[key])&&source[key].length<=max);
  const forms=source.templateForms,slotOwner=(parent,slot)=>{
   valid(parent===null||(Number.isSafeInteger(parent)&&parent>=1&&parent<=forms.length));
   if(slot===null){ /* Nearest-form ancestry can skip non-form expression nodes. */ }
   else valid(Number.isSafeInteger(slot)&&slot>=0&&slot<8192&&parent!==null&&forms[parent-1].kind==='Output');
  };
  const base=(item,i)=>valid(item.ordinal===i+1&&AST_KINDS.has(item.kind)&&source.nodeCounts[item.kind]>0&&Number.isSafeInteger(item.line)&&item.line>=1&&item.line<=MAX_FILE+1);
  const formCounts={};
  for(const [i,f]of forms.entries()){
   protocol(f,['ordinal','kind','line','parentForm','outputSlot',...(['Macro','Block'].includes(f.kind)?['name']:[])]);base(f,i);valid(FORM_KINDS.has(f.kind)&&(f.parentForm===null||f.parentForm<f.ordinal));slotOwner(f.parentForm,f.outputSlot);if('name'in f)valid(typeof f.name==='string'&&Buffer.byteLength(f.name)<=256);formCounts[f.kind]=(formCounts[f.kind]||0)+1;
  }
  for(const kind of FORM_KINDS)valid((source.nodeCounts[kind]||0)===(formCounts[kind]||0));
  const slots=new Map();let decodedBytes=0;
  const claim=(parent,slot)=>{const key=parent+':'+slot;valid(!slots.has(key));slots.set(key,true);};
  const decode=item=>{valid(typeof item.textBase64==='string'&&item.textBase64.length<=4*Math.ceil(MAX_FILE/3));const raw=Buffer.from(item.textBase64,'base64');valid(raw.length<=MAX_FILE&&raw.toString('base64')===item.textBase64);decodedBytes+=raw.length;valid(decodedBytes<=2*MAX_FILE);try{return new TextDecoder('utf8',{fatal:true}).decode(raw);}catch{throw new AuditError('template_parser_unavailable');}};
  const texts=[];
  for(const [key,kind]of [['literalFragments','TemplateData'],['stringConstants','Const']]){
   for(const [i,f]of source[key].entries()){
    protocol(f,['ordinal','kind','line','textBase64','parentForm','outputSlot']);base(f,i);valid(f.kind===kind);slotOwner(f.parentForm,f.outputSlot);
    if(kind==='TemplateData'){valid(f.outputSlot!==null);claim(f.parentForm,f.outputSlot);}
    texts.push({text:decode(f),origin:{kind:key,ordinal:f.ordinal,line:f.line,parentForm:f.parentForm,outputSlot:f.outputSlot}});
   }
  }
  valid(source.literalFragments.length===(source.nodeCounts.TemplateData||0)&&source.stringConstants.length<=(source.nodeCounts.Const||0));
  for(const [i,f]of source.outputExpressions.entries()){protocol(f,['ordinal','kind','line','parentForm','outputSlot']);base(f,i);slotOwner(f.parentForm,f.outputSlot);valid(f.outputSlot!==null&&f.kind!=='TemplateData');claim(f.parentForm,f.outputSlot);}
  for(const f of forms)if(f.kind==='Output'){const n=[...slots.keys()].filter(k=>k.startsWith(f.ordinal+':')).length;for(let i=0;i<n;i++)valid(slots.has(f.ordinal+':'+i));}
  for(const f of source.stringConstants)if(f.outputSlot!==null)valid(source.outputExpressions.some(x=>x.kind==='Const'&&x.parentForm===f.parentForm&&x.outputSlot===f.outputSlot));
  let referenceTargets=0;
  for(const [i,r]of source.references.entries()){
   protocol(r,['ordinal','kind','line','targets','resolved','formOrdinal']);base(r,i);valid(['Extends','Include','Import','FromImport'].includes(r.kind)&&r.resolved===false&&Number.isSafeInteger(r.formOrdinal)&&forms[r.formOrdinal-1]?.kind===r.kind);
   valid(r.targets===null||(Array.isArray(r.targets)&&r.targets.every(v=>typeof v==='string'&&Buffer.byteLength(v)<=256)));referenceTargets+=r.targets?.length||0;valid(referenceTargets<=1024);
  }
  valid(source.references.length===['Extends','Include','Import','FromImport'].reduce((n,k)=>n+(source.nodeCounts[k]||0),0));
  const literals=texts.map(x=>classifyLiteral(x.text,x.origin));
  const counts={templateForms:forms.length,literalFragments:source.literalFragments.length,outputExpressions:source.outputExpressions.length,stringConstants:source.stringConstants.length,unresolvedReferences:source.references.length,literalScripts:literals.reduce((n,x)=>n+x.scripts.length,0),literalScriptBodies:literals.reduce((n,x)=>n+x.scripts.reduce((m,y)=>m+y.functions.length,0),0),literalHandlers:literals.reduce((n,x)=>n+x.handlers.length,0),literalHandlerBodies:literals.reduce((n,x)=>n+x.handlers.reduce((m,y)=>m+y.functions.length,0),0),externalScriptCandidates:literals.reduce((n,x)=>n+x.external.length,0),unparsedCandidates:literals.reduce((n,x)=>n+x.unparsed.length,0),unclassifiedFragments:literals.length};
  need(literals.reduce((n,x)=>n+x.scriptTags,0)<=32&&counts.literalHandlers+counts.literalScripts+counts.externalScriptCandidates+counts.unparsedCandidates<=1024&&counts.literalScriptBodies+counts.literalHandlerBodies<=1024,'input_bound');
  return{grammar:source,literals,counts,templateExecuted:false,externalScriptsLoaded:false,sourceColumnsEstablished:false,templateFunctionInventoryComplete:false,generatedExecutableCoverageProved:false};
 }
 return{classifyLiteral,analyzeTemplate,countFields:COUNT_FIELDS};
};
